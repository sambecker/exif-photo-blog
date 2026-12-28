import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import {
  StdioServerTransport,
} from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { connect, uploadFile } from './photo-import.mjs';

const { values } = parseArgs({ options: { base: { type: 'string' } } });
if (!values.base) {
  throw new Error('Usage: node scripts/photo-mcp.mjs --base URL');
}

const guide = process.env.PHOTO_AGENT_GUIDE
  ? await readFile(process.env.PHOTO_AGENT_GUIDE, 'utf8')
  : '';

const instructions = [
  'Manages photos on an exif-photo-blog site.',
  'Call site_vocabulary first, and match existing tags, albums,',
  'and the voice of recent titles and captions.',
  'Prefer existing tags and albums over new ones.',
  'Keep photos private until the owner asks to publish them.',
  guide && `\nOwner's guide:\n${guide}`,
].filter(Boolean).join(' ');

const server = new McpServer(
  { name: 'exif-photo-blog', version: '1.0.0' },
  { instructions },
);

// Sign in lazily, and again if the session expires
let api;
const call = async (...args) => {
  api ??= await connect(values.base);
  try {
    return await api.request(...args);
  } catch (error) {
    if (!/HTTP 401/.test(error.message)) { throw error; }
    api = await connect(values.base);
    return api.request(...args);
  }
};

const json = data => ({
  content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
});

const visibility = z.enum(['default', 'exclude', 'private'])
  .describe('default: public, exclude: hidden from feeds, private: admins');

server.registerTool('site_vocabulary', {
  description: 'Existing tags, albums, recipes, cameras, lenses, films, ' +
    'and recent published titles, captions, and tags',
}, async () => json(await call('GET', '/api/photos/vocabulary')));

server.registerTool('list_photos', {
  description: 'List photos (id, title, url, takenAt, visibility)',
  inputSchema: { visibility: visibility.optional() },
}, async ({ visibility }) => json(await call('GET', '/api/photos/list' +
  (visibility ? `?${new URLSearchParams({ visibility })}` : ''))));

server.registerTool('list_uploads', {
  description: 'List pending uploads not yet added as photos',
}, async () => json(await call('GET', '/api/import/uploads')));

server.registerTool('get_photo', {
  description: 'Get a photo\'s editable fields, EXIF, and a 640px preview',
  inputSchema: { id: z.string() },
}, async ({ id }) => {
  const photo = await call('GET', `/api/photos/${encodeURIComponent(id)}`);
  const { content } = json(photo);
  const preview = await fetch(photo.previewUrl);
  if (preview.ok) {
    content.push({
      type: 'image',
      // Optimized previews are always jpg
      mimeType: 'image/jpeg',
      data: Buffer.from(await preview.arrayBuffer()).toString('base64'),
    });
  }
  return { content };
});

server.registerTool('update_photo', {
  description: 'Edit a photo. Omitted fields are unchanged; tags and ' +
    'albums replace the existing lists. Set visibility to publish.',
  inputSchema: {
    id: z.string(),
    title: z.string().optional(),
    caption: z.string().optional(),
    semanticDescription: z.string().optional(),
    tags: z.array(z.string()).optional(),
    albums: z.array(z.string()).optional(),
    visibility: visibility.optional(),
    favorite: z.boolean().optional(),
  },
}, async ({ id, ...edit }) =>
  json(await call('PATCH', `/api/photos/${encodeURIComponent(id)}`, edit)));

const addOptions = {
  title: z.string().optional()
    .describe('Omit to use EXIF or AI-generated title'),
  tags: z.array(z.string()).optional(),
  visibility: visibility.default('private'),
};

server.registerTool('upload_photo', {
  description: 'Upload a local jpg or png file as a new photo',
  inputSchema: { path: z.string(), ...addOptions },
}, async ({ path, tags, ...options }) => {
  api ??= await connect(values.base);
  return json(await uploadFile(api, path, {
    ...options,
    tags: tags?.join(','),
  }));
});

server.registerTool('add_upload', {
  description: 'Add a pending upload (from list_uploads) as a photo',
  inputSchema: { uploadUrl: z.string(), ...addOptions },
}, async ({ tags, ...options }) => json(await call('POST', '/api/import/add', {
  ...options,
  tags: tags?.join(','),
})));

await server.connect(new StdioServerTransport());

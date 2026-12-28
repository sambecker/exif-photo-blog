import { auth } from '@/auth/server';
import {
  getPhotos,
  getUniqueCameras,
  getUniqueFilms,
  getUniqueLenses,
  getUniqueRecipes,
  getUniqueTags,
} from '@/photo/query';
import { getAlbumsWithMeta } from '@/album/query';
import { isTagFavs } from '@/tag';

export const runtime = 'nodejs';

// Existing vocabulary and recent writing, so agents can match site patterns
export async function GET() {
  if (!(await auth())?.user) {
    return new Response('Unauthorized', { status: 401 });
  }

  const [tags, albums, recipes, cameras, lenses, films, recent] =
    await Promise.all([
      getUniqueTags(true),
      getAlbumsWithMeta(),
      getUniqueRecipes(true),
      getUniqueCameras(true),
      getUniqueLenses(true),
      getUniqueFilms(),
      getPhotos({ limit: 20 }),
    ]);

  return Response.json({
    tags: tags
      .filter(({ tag }) => !isTagFavs(tag))
      .map(({ tag, count }) => ({ tag, count })),
    albums: albums.map(({ album, count }) => ({
      title: album.title,
      subhead: album.subhead,
      count,
    })),
    recipes: recipes.map(({ recipe, count }) => ({ recipe, count })),
    cameras: cameras.map(({ camera, count }) => ({
      camera: [camera.make, camera.model].filter(Boolean).join(' '),
      count,
    })),
    lenses: lenses.map(({ lens, count }) => ({
      lens: [lens.make, lens.model].filter(Boolean).join(' '),
      count,
    })),
    films: films.map(({ film, count }) => ({ film, count })),
    recentPublished: recent.map(({ title, caption, tags }) => ({
      title: title ?? '',
      caption: caption ?? '',
      tags: tags.filter(tag => !isTagFavs(tag)),
    })),
  }, { headers: { 'Cache-Control': 'no-store' } });
}

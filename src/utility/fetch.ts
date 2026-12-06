export const fetchUrlWithByteLimit = async (
  url: string,
  maxBytes: number,
): Promise<ArrayBuffer> => {
  const response = await fetch(url, { cache: 'no-store' });

  if (!response.ok) {
    // A cloned response can delay cancellation until its other branch drains.
    // Cleanup must not block reporting an HTTP error or a size-limit failure.
    void response.body?.cancel().catch(() => undefined);
    throw new Error(`Fetch failed with status ${response.status}`);
  }

  // Cloud storage providers report `content-length` on GET, allowing most
  // oversized images to be rejected before the body is read. The stream
  // below is what enforces the cap when the header is missing or too small.
  const contentLength = Number(response.headers.get('content-length'));
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    void response.body?.cancel().catch(() => undefined);
    throw new Error(`Image is too large (${contentLength} bytes)`);
  }

  if (!response.body) {
    return new ArrayBuffer(0);
  }

  const reader = response.body.getReader();
  // Preallocating avoids holding the image in memory twice
  let preallocated = contentLength > 0
    ? new Uint8Array(contentLength)
    : undefined;
  const chunks: Uint8Array[] = [];
  let byteLength = 0;

  try {
    let result = await reader.read();
    while (!result.done) {
      const chunk = result.value;
      if (byteLength + chunk.byteLength > maxBytes) {
        throw new Error(`Image is too large (max ${maxBytes} bytes)`);
      }
      if (
        preallocated &&
        byteLength + chunk.byteLength <= preallocated.byteLength
      ) {
        preallocated.set(chunk, byteLength);
      } else {
        // Header understated the body, so collect chunks instead
        if (preallocated) {
          chunks.push(preallocated.subarray(0, byteLength));
          preallocated = undefined;
        }
        chunks.push(chunk);
      }
      byteLength += chunk.byteLength;
      result = await reader.read();
    }

    if (preallocated) {
      return byteLength === preallocated.byteLength
        ? preallocated.buffer
        : preallocated.buffer.slice(0, byteLength);
    }

    const bytes = new Uint8Array(byteLength);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return bytes.buffer;
  } finally {
    void reader.cancel().catch(() => undefined);
  }
};

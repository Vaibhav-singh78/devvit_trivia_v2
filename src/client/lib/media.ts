const IMAGE_BUCKET = 'chronicle-images';
const IMAGE_PROXY_PATH = '/api/images?path=';
const STORAGE_MARKER = '/storage/v1/object/public/';

export const mediaSrc = (value: string): string => {
  if (value === '' || value.startsWith('/')) return value;
  if (!value.includes('://')) {
    return `${IMAGE_PROXY_PATH}${encodeURIComponent(value)}`;
  }
  const markerIndex = value.indexOf(STORAGE_MARKER);
  if (markerIndex === -1) return value;
  const afterMarker = value.slice(markerIndex + STORAGE_MARKER.length);
  const bucketPrefix = `${IMAGE_BUCKET}/`;
  if (!afterMarker.startsWith(bucketPrefix)) return value;
  const bucketPath = afterMarker.slice(bucketPrefix.length);
  if (bucketPath === '') return value;
  return `${IMAGE_PROXY_PATH}${encodeURIComponent(bucketPath)}`;
};

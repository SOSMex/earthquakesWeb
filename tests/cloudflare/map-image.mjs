import sharp from 'sharp';

// Synthetic coastline, road and pin with flat, high-contrast sample regions.
// Return the same retina dimensions as the requested static image.
export async function mapImage(height) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="2400" height="${height * 2}" viewBox="0 0 1200 ${height}">
    <rect width="1200" height="${height}" fill="#00badb"/>
    <path d="M0 0 H410 L350 ${height / 2} L430 ${height} H0Z" fill="#69cf72"/>
    <path d="M10 10 L320 ${height - 12}" stroke="#ffe268" stroke-width="10"/>
    <g transform="translate(600 ${height / 2})">
      <path fill="#ef2852" d="M-38 0 A38 38 0 1 1 38 0 L0 70Z"/>
      <circle r="14" fill="white"/>
    </g>
  </svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

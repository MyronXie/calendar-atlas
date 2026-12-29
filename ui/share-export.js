// Browser PNG export helpers shared by the report preview dialog.
export async function encodePng(image) {
 const png = await new Promise((resolve) => image.toBlob(resolve, 'image/png'));
 if (!png) throw Error('PNG 编码失败');
 return png;
}
export function safeFilename(name) {
 const base = String(name || '')
  .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-')
  .replace(/\s+/g, ' ')
  .trim()
  .slice(0, 120);
 return base || 'atlas-export';
}
export function downloadPng(png, filename, dialog) {
 const url = URL.createObjectURL(png);
 const link = document.createElement('a');
 link.download = safeFilename(filename) + '.png';
 link.href = url;
 // A native modal makes the surrounding page inert.
 dialog.append(link);
 link.click();
 link.remove();
 setTimeout(() => URL.revokeObjectURL(url), 30000);
}

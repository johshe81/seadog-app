const documents: Record<string, [type: string, label: string]> = {
  pdf: ['application/pdf', 'PDF document'],
  doc: ['application/msword', 'Word document'],
  docx: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'Word document'],
  xls: ['application/vnd.ms-excel', 'Excel spreadsheet'],
  xlsx: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Excel spreadsheet'],
  ppt: ['application/vnd.ms-powerpoint', 'PowerPoint presentation'],
  pptx: ['application/vnd.openxmlformats-officedocument.presentationml.presentation', 'PowerPoint presentation'],
  json: ['application/json', 'JSON file'],
  xml: ['application/xml', 'XML file'],
  csv: ['text/csv', 'CSV file'],
  txt: ['text/plain', 'Text file'],
  zip: ['application/zip', 'ZIP archive'],
  rar: ['application/vnd.rar', 'RAR archive'],
  '7z': ['application/x-7z-compressed', '7-Zip archive'],
  tar: ['application/x-tar', 'TAR archive'],
  gz: ['application/gzip', 'Gzip archive'],
  apk: ['application/vnd.android.package-archive', 'Android app'],
  jar: ['application/java-archive', 'Java archive'],
};
const byExtension: Record<string, string> = { svg: 'image/svg+xml', webp: 'image/webp', ...Object.fromEntries(Object.entries(documents).map(([ext, [type]]) => [ext, type])) };

export const ACCEPT = ['image/*', 'audio/mpeg', 'audio/wav', '.mp3', '.wav', ...Object.keys(byExtension).map(ext => `.${ext}`)].join(',');

export const documentLabel = (contentType: string) => Object.values(documents).find(([type]) => type === contentType)?.[1] ?? 'File';

const extensions: Record<string, string> = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/svg+xml': 'svg', 'audio/mpeg': 'mp3', 'audio/wav': 'wav',
  ...Object.fromEntries(Object.entries(documents).map(([ext, [type]]) => [type, ext])),
};

const MAX_NAME_LENGTH = 200;

/** File names come encrypted from the sender, so the extension always follows the stored type: a "PDF" can't be saved as "invoice.exe". */
export function safeName(name: string | null | undefined, contentType: string) {
  const stem = (name ?? '').split(/[\\/]/).pop()!.replace(/\.[^.]*$/, '').trim().slice(0, MAX_NAME_LENGTH);
  return `${stem || 'seadog-file'}.${extensions[contentType] ?? 'bin'}`;
}

// Known extensions decide the type: browsers report none for Office files when Office isn't installed,
// and Windows with Excel reports .csv as application/vnd.ms-excel.
export function withType(file: File) {
  const type = byExtension[file.name.split('.').pop()!.toLowerCase()];
  return !type || type === file.type ? file : new File([file], file.name, { type });
}

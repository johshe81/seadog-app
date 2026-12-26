import { expect, it } from 'vitest';
import { ACCEPT, documentLabel, safeName, withType } from './fileTypes';

it('takes the type from known extensions and otherwise keeps the reported one', () => {
  expect(withType(new File(['x'], 'Plan.DOCX')).type).toBe('application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  expect(withType(new File(['x'], 'logo.svg')).type).toBe('image/svg+xml');
  expect(withType(new File(['x'], 'data.json')).type).toBe('application/json');
  expect(withType(new File(['x'], 'a.pdf', { type: 'application/pdf' })).type).toBe('application/pdf');
  expect(withType(new File(['x'], 'rows.csv', { type: 'application/vnd.ms-excel' })).type).toBe('text/csv');
  expect(withType(new File(['x'], 'notes.txt')).type).toBe('text/plain');
  expect(withType(new File(['x'], 'song.mp3', { type: 'audio/mpeg' })).type).toBe('audio/mpeg');
  expect(withType(new File(['x'], 'archive.zip', { type: 'application/x-zip-compressed' })).type).toBe('application/zip');
  expect(withType(new File(['x'], 'app.APK')).type).toBe('application/vnd.android.package-archive');
  expect(withType(new File(['x'], 'setup.exe')).type).toBe('');
});

it('labels documents and accepts their extensions', () => {
  expect(documentLabel('application/vnd.ms-excel')).toBe('Excel spreadsheet');
  expect(documentLabel('application/vnd.rar')).toBe('RAR archive');
  expect(documentLabel('application/x-unknown')).toBe('File');
  for (const ext of ['.webp', '.pdf', '.docx', '.xlsx', '.pptx', '.json', '.xml', '.csv', '.txt', '.zip', '.rar', '.7z', '.tar', '.gz', '.apk', '.jar']) expect(ACCEPT.split(',')).toContain(ext);
});

it.each([
  ['Q3 report.pdf', 'application/pdf', 'Q3 report.pdf'],
  ['invoice.exe', 'application/pdf', 'invoice.pdf'],
  ['photo.jpeg', 'image/jpeg', 'photo.jpg'],
  [String.raw`C:\Users\me\data.json`, 'application/json', 'data.json'],
  ['../../etc/passwd', 'application/xml', 'passwd.xml'],
  ['party.gif', 'image/gif', 'party.gif'],
  ['backup.tar.gz', 'application/gzip', 'backup.tar.gz'],
  ['game.exe', 'application/java-archive', 'game.jar'],
  ['  .pdf', 'application/pdf', 'seadog-file.pdf'],
  [null, 'audio/mpeg', 'seadog-file.mp3'],
  ['blob', 'application/x-unknown', 'blob.bin'],
])('names %s of type %s as %s, with the extension of its type', (name, type, expected) => {
  expect(safeName(name, type)).toBe(expected);
});

it('caps long names', () => expect(safeName(`${'a'.repeat(500)}.pdf`, 'application/pdf')).toBe(`${'a'.repeat(200)}.pdf`));

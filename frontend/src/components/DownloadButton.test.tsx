import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { DownloadButton } from './DownloadButton';
import { FileAttachment } from './FileAttachment';

it.each([
  ['the download button', (onDownload: () => Promise<unknown>) => <DownloadButton label="Download" onDownload={onDownload} />],
  ['a file bubble', (onDownload: () => Promise<unknown>) => <FileAttachment label="PDF document" onOpen={onDownload} />],
])('ignores more taps on %s until the download is done', async (_, element) => {
  let finish = () => {};
  const onDownload = vi.fn(() => new Promise<void>(r => { finish = r; }));
  render(element(onDownload));
  const button = screen.getByRole('button');

  fireEvent.click(button);
  fireEvent.click(button);
  expect(onDownload).toHaveBeenCalledOnce();
  expect(button.getAttribute('aria-disabled')).toBe('true');

  finish();
  await waitFor(() => expect(button.getAttribute('aria-disabled')).toBe('false'));
  fireEvent.click(button);
  expect(onDownload).toHaveBeenCalledTimes(2);
});

import { useBusy } from '../useBusy';
import { Button } from './Button';

type DownloadButtonProps = {
  /** What it downloads, for screen readers, e.g. "Download 3 photos". */
  label: string;
  title?: string;
  className?: string;
  onDownload: () => Promise<unknown>;
};

/** Spins and ignores further taps until `onDownload` settles. */
export function DownloadButton({ label, title = 'Download', className, onDownload }: DownloadButtonProps) {
  const [downloading, download] = useBusy(onDownload);
  // Not `loading`, which disables the button: it would lose focus, and the photo viewer's arrow keys with it.
  return <Button type="button" variant="icon" className={className} icon={downloading ? 'loader' : 'download'} aria-disabled={downloading} aria-label={label} title={title} onClick={download} />;
}

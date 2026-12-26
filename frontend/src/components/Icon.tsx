import styles from './Icon.module.css';

const paths = {
  hamburger: 'M4 6h16M4 12h16M4 18h16',
  back: 'M15 6l-6 6 6 6',
  next: 'M9 6l6 6-6 6',
  plus: 'M12 5v14M5 12h14',
  heart: 'M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z',
  loader: 'M21 12a9 9 0 1 1-6.22-8.56',
  dot: 'M8 12a4 4 0 1 0 8 0a4 4 0 1 0-8 0',
  download: 'M12 3v12M7 10l5 5 5-5M5 21h14',
  edit: 'M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z',
  trash: 'M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v6M14 11v6',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  check: 'M5 12l5 5 9-10',
  close:'M6 6l12 12M18 6L6 18',
  attach: 'M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48',
  play: 'M7 4l13 8-13 8z',
  pause: 'M8 5v14M16 5v14',
  rewind: 'M3 12a9 9 0 1 0 2.64-6.36L3 8.27M3 3v5.27h5.27',
  forward: 'M21 12a9 9 0 1 1-2.64-6.36L21 8.27M21 3v5.27h-5.27',
  gif: 'M3 6h18v12H3zM10 10H8v4h2v-2h-1M12.5 10v4M15 14v-4h2.5M15 12h2',
  smile:'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01',
  file:'M14 3H6v18h12V7zM14 3v4h4M9 13h6M9 17h6',
  send: 'M22 2L11 13M22 2l-7 20-4-9-9-4z',
  calendar: 'M3 5h18v16H3zM3 10h18M8 3v4M16 3v4',
  pin: 'M12 21s-7-6.2-7-12a7 7 0 0 1 14 0c0 5.8-7 12-7 12zM12 11.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
};

export type IconName = keyof typeof paths;

export function Icon({ name }: { name: IconName }) {
  return (
    <svg className={name === 'loader' ? styles.spin : undefined} width="20" height="20" viewBox="0 0 24 24" fill={name === 'dot' ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={paths[name]} />
    </svg>
  );
}

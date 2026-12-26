import type { Meta, StoryObj } from '@storybook/react-vite';
import { useRef } from 'react';
import { expect, userEvent, waitFor } from 'storybook/test';
import { Button } from './Button';
import { Lightbox } from './Lightbox';

function Demo() {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <Button onClick={() => dialog.current?.showModal()}>Open</Button>
      <Lightbox ref={dialog} label="Preview"><div style={{ width: '20rem', height: '12rem', background: '#9e9e9e' }} /></Lightbox>
    </>
  );
}

const meta = {
  component: Lightbox,
  render: () => <Demo />,
} satisfies Meta<typeof Lightbox>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Opened: Story = {
  args: { ref: null, label: 'Preview', children: null },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Open' }));
    const dialog = canvas.getByRole('dialog', { name: 'Preview' });
    await expect(dialog).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(dialog).not.toBeVisible());
  },
};

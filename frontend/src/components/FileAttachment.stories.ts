import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent } from 'storybook/test';
import { FileAttachment } from './FileAttachment';

const meta = {
  component: FileAttachment,
  args: { name: 'Q3 report.pdf', label: 'PDF document', onOpen: fn(async () => {}) },
} satisfies Meta<typeof FileAttachment>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Pdf: Story = {};
export const Spreadsheet: Story = { args: { name: 'Budget 2027.xlsx', label: 'Excel spreadsheet' } };
export const LongName: Story = { args: { name: 'Minutes of the quarterly harbour master committee meeting, final revised version.docx', label: 'Word document' } };
export const Unnamed: Story = { args: { name: null } };
export const Downloading: Story = {
  args: { onOpen: fn(() => new Promise(() => {})) },
  play: async ({ canvas }) => {
    const file = canvas.getByRole('button', { name: 'Download Q3 report.pdf' });
    await userEvent.click(file);
    await expect(file).toHaveAttribute('aria-disabled', 'true');
  },
};
export const Opening: Story = {
  play: async ({ canvas, args }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Download Q3 report.pdf' }));
    await expect(args.onOpen).toHaveBeenCalled();
  },
};

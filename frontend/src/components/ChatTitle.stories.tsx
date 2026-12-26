import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent } from 'storybook/test';
import { ChatTitle } from './ChatTitle';

const meta = {
  component: ChatTitle,
  args: { title: 'Weekend trip', onRename: fn() },
} satisfies Meta<typeof ChatTitle>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Titled: Story = {};
export const Untitled: Story = { args: { title: '' } };
export const LongTitle: Story = {
  args: { title: 'Did the deploy go out to the staging cluster before the freeze started, or do we need to wait until Monday morning?' },
  decorators: [Story => <div style={{ width: '16rem' }}><Story /></div>],
};

export const Renaming: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Weekend trip' }));
    const input = canvas.getByRole('textbox', { name: 'Chat title' });
    await expect(input).toHaveAttribute('maxlength', '120');
    await userEvent.clear(input);
    await userEvent.type(input, '  Lake house  {Enter}');
    await expect(args.onRename).toHaveBeenCalledWith('Lake house');
    await expect(canvas.getByRole('button', { name: 'Weekend trip' })).toBeVisible();
  },
};

export const CancellingRename: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Weekend trip' }));
    await userEvent.type(canvas.getByRole('textbox', { name: 'Chat title' }), ' and more{Escape}');
    await expect(args.onRename).not.toHaveBeenCalled();
  },
};

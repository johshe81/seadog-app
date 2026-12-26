import type { MouseEvent } from 'react';
import { AppLayout } from './AppLayout';
import { ChatList } from './ChatList';
import { ChatPaneSkeleton } from './ChatPaneSkeleton';
import { Sidebar } from './Sidebar';
import { Skeleton } from './Skeleton';
import './tokens.css';

type AppSkeletonProps = {
  showList?: boolean;
  onNewChat: () => void;
  onCalendarClick: (e: MouseEvent<HTMLAnchorElement>) => void;
};

/** The same loading chat list and pane the app shows next, so each side swaps in on its own without a flash in between. */
export function AppSkeleton({ showList, onNewChat, onCalendarClick }: AppSkeletonProps) {
  return (
    <AppLayout showList={showList} busy sidebar={<Sidebar menu={<Skeleton />} onCalendarClick={onCalendarClick}><ChatList onLinkClick={() => {}} onNewChat={onNewChat} /></Sidebar>}>
      <ChatPaneSkeleton />
    </AppLayout>
  );
}

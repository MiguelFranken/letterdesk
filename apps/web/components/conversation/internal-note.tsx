import { Lock } from "lucide-react";

import type { InternalNote } from "@letterdesk/database/schema";
import { Avatar, initials } from "@letterdesk/ui/components/avatar";
import {
  Bubble,
  BubbleContent,
} from "@letterdesk/ui/patterns/conversation/bubble";
import {
  Message,
  MessageContent,
  MessageHeader,
} from "@letterdesk/ui/patterns/conversation/message";

import { MessageTime } from "./message-time";

export function NoteEntry({
  note,
  showDate,
}: {
  note: InternalNote;
  showDate: boolean;
}) {
  return (
    <article aria-label="Internal note">
      <Message align="end" className="items-start gap-2.5">
        <Avatar className="border-warning/20 bg-warning/10 text-warning">
          {initials(note.author)}
        </Avatar>
        <MessageContent className="items-end gap-1">
          <MessageHeader className="min-h-7 flex-wrap justify-end gap-x-2 gap-y-1 px-0">
            <span className="flex items-center gap-1 font-medium text-warning">
              <Lock size={13} aria-hidden />
              Internal note
            </span>
            <MessageTime value={note.created_at} showDate={showDate} />
            <span
              className="truncate text-ui font-heading text-body"
              title={note.author}
            >
              {note.author}
            </span>
          </MessageHeader>
          <Bubble
            align="end"
            variant={null}
            className="max-w-[95%] sm:max-w-[84%]"
          >
            <BubbleContent className="rounded-tr-sm border-warning/20 bg-warning/10 px-3.5 py-2.5 text-reading leading-6 whitespace-pre-wrap text-body wrap-anywhere">
              {note.body}
            </BubbleContent>
          </Bubble>
        </MessageContent>
      </Message>
    </article>
  );
}

export type NoteEditor = {
  body: string;
  setBody: (body: string) => void;
  save: () => Promise<void>;
};

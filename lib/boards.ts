import type { LineIconName } from "@/components/line-icons";

/** The campus boards. A post's `tag` column holds the board id. */
export const BOARDS = [
  { id: "general", name: "Bench Talk", icon: "chat", blurb: "Anything on your mind, from the back bench." },
  { id: "drop", name: "9 PM Drop", icon: "crown", blurb: "One question at 9 PM. The best answer wears the crown for 24 hours." },
  { id: "mess", name: "Mess Menu", icon: "cup", blurb: "Rate today’s dishes before you queue. Know what’s worth the walk." },
  { id: "league", name: "Hostel League", icon: "trophy", blurb: "Hostel wins, shout-outs and bragging rights." },
  { id: "issues", name: "Facilities", icon: "megaphone", blurb: "Report what’s broken in your hostel, upvote it and track the fix." },
] as const satisfies readonly { id: string; name: string; icon: LineIconName; blurb: string }[];

export type Board = (typeof BOARDS)[number];

export const findBoard = (id: string): Board | undefined => BOARDS.find((board) => board.id === id);

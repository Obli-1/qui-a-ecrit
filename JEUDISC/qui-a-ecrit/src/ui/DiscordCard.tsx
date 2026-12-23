import { AnimatePresence, motion } from "motion/react";
import { Avatar, hash } from "./Avatar";
import { Media, type MediaState } from "./Media";

const NAME = ["#f47fff", "#5fd3bc", "#ffb454", "#8ea6ff", "#ff8a8a", "#9fe870"];

/** Le message, présenté comme dans un salon Discord. Avec `author`, le faux pseudo laisse place au vrai. */
export function DiscordCard({ alias, seed, content, media, play, author, big }: {
  alias: string; seed: number; content: string; media?: MediaState | null; play?: boolean; author?: { name: string; avatar?: string | null } | null; big?: boolean;
}) {
  const size = big ? 48 : 42;
  return (
    <figure className="flex gap-3 rounded-xl bg-chat p-4 text-left text-chat-ink sm:gap-4 sm:p-5">
      <motion.span key={author ? "vrai" : "faux"} initial={{ scale: author ? .6 : 1 }} animate={{ scale: 1 }} className="shrink-0">
        {author ? <Avatar seed={hash(author.name)} src={author.avatar} size={size} /> : <Avatar seed={seed} size={size} />}
      </motion.span>
      <div className="min-w-0 flex-1">
        <figcaption className="flex flex-wrap items-center gap-x-2.5">
          <span className="relative inline-block overflow-hidden pr-0.5">
            <strong className={`font-semibold ${big ? "text-lg" : "text-base"}`} style={{ color: author ? "#fff" : NAME[seed % NAME.length] }}>{author ? author.name : alias}</strong>
            <AnimatePresence>{author && <motion.span key="bar" className="absolute inset-0 bg-black" initial={{ x: 0 }} animate={{ x: "102%" }} transition={{ delay: .2, duration: .4, ease: [.7, 0, .3, 1] }} />}</AnimatePresence>
          </span>
          <span className="text-xs text-chat-mute">date masquée</span>
        </figcaption>
        {content && <blockquote className={`mt-0.5 leading-snug break-words whitespace-pre-wrap ${big ? (content.length > 220 ? "text-lg" : "text-xl sm:text-2xl") : "text-base"}`}>{content}</blockquote>}
        {media && <Media m={media} big={big} play={play} />}
        <div aria-hidden className="mt-3 flex gap-1.5 text-sm text-chat-mute">{["💀", "😭", "🤨"].map((e) => <span key={e} className="rounded-md bg-chat-side px-2 py-0.5">{e} ?</span>)}</div>
      </div>
    </figure>
  );
}

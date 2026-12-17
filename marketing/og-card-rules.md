# Link-card rules: stop the scroll, click to answer

Rules for every card `scripts/og/` draws (1200×630, shown about 500px wide on a
phone). Sources: X's card format, Latent Space's AEO card (strong frame, title
far too long), Vercel/Linear OG cards (one consistent branded frame), Stratechery
and Simon Willison (recognisable at a glance, every time), YouTube thumbnail
practice (MrBeast, Paddy Galloway: three words, one focal point, contrast, a
question the thumbnail raises and only the video answers).

1. **The image is the whole card.** X no longer prints the page title under a
   link card, only the image with a "From <domain>" label over its bottom-left
   corner. The headline lives in the image, and the bottom-left ~10% × 40% stays
   empty.
2. **Three to six words, eight at most, set big.** The headline is at least
   64px on the 1200px canvas (about 27px on a phone). If it needs a second
   sentence, it goes on the page, not the card. Latent Space's 20-word title is
   the anti-pattern. Under it, at most one subtitle line of 8–12 words, written
   as a hook, never a cut-off description (scripts/og/subtitles.mjs).
3. **One focal visual.** A giant number, one bar chart, or one ranked list.
   Never two competing elements, never a paragraph.
4. **Contrast on both timelines.** X is black (dark mode) or white (light mode).
   Stay in the brand (white, near-black serif) but give a white card a grey
   hairline frame so it holds its edge on light mode. One saturated accent, the
   yellow, as a full-height highlighter behind the title (tight padding) or a
   block behind the big number on stat cards. Never a stripe through the middle
   of the letters: it looks accidental.
5. **Open a curiosity gap.** Ask the question and show the shape of the answer
   (the #1 bar at 93%, the gap to #2) but hide the payoff (the #1 name), so the
   click is how you find out. Don't repeat in the image what the post text says.
   Exception: when the number is the payoff (the OSS bot's PRs merged), lead with
   the number.
6. **Tease only what the page pays off.** Every number is real, labelled and on
   the page one click away. No bait the page doesn't answer; trust compounds.
7. **One recognisable frame.** Same white background, serif type, small filled
   "Rhys" badge bottom-right (its shape reads even at 250px) with one small
   flourish beside it: two slanted strokes, near-black and yellow. No URL: X
   already shows the domain. Rhys tried a watercolor blot and rejected it; keep
   decoration crisp and flat.
   Cards are generated from page data, so they are never stale.
8. **Judge at real size, by an outside eye.** Render at 500px on a mock dark
   (and light) X timeline and have someone who hasn't seen the work pick what
   they'd stop on and click.

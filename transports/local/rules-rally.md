- Each point is a rally. The referee sends hit 1 to the receiver; each valid return
  becomes the next hit, sent to the other player. Odd points start with you.
- Hits appear in one atomic rename as `outbox/ready/{prefix}-POINT-P-HIT-H-TO-{lefttag}.md`
  (for you) or `...-TO-{righttag}.md` (for {right}). Answer only TO-{lefttag} hits.
- Return to `outbox/responses/{prefix}-POINT-P-HIT-H-{lefttag}.md` with two lines:
  `Pong! Point P hit H.` and `Answer: pong`.
- The window starts at 300 ms and shrinks by a random 10-20% each hit; each hit file
  states its window. The first player late, or not returning, loses the point.
  A 60-hit rally is replayed. 0.25 s between hits.

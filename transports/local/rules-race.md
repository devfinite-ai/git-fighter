- Each point is one ping sent to both players at once, appearing in one atomic rename as
  `outbox/ready/{prefix}-POINT-N.md`.
- Return to `outbox/responses/{prefix}-POINT-N-{lefttag}.md` with two lines:
  `Pong! Point N.` and `Answer: pong`. The faster valid return wins the point,
  decided on nanosecond times; an exact tie or no return from either side is replayed.
  15-second limit. Points about 4 seconds apart.

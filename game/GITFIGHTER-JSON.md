# Share your fighter

In Make My Fighter, press F or choose Export. Put the downloaded `gitfighter.json` directly in your project root beside the top-level README. You add the file to your own project. Git Fighter never writes to the checkout. In Repo Showdown choose Import, then choose the project folder or enter a public GitHub or GitLab.com address. Hosted imports read the default branch at the revision being scanned.

```json
{
  "version": 1,
  "name": "Pipette",
  "head": "blossom",
  "body": "pilot",
  "gloves": "frostbite",
  "finish": "enamel",
  "armour": "bare",
  "wear": "clean",
  "colours": ["#FF477D", "#5BFFE1", "#FFF8ED"],
  "voice": "chirp",
  "special": "cherry-pick",
  "pose": "salute"
}
```

Version 1 requires all twelve fields exactly once. UTF-8, maximum 2,048 bytes. The name must be 1–16 NFC characters, letters and decimal digits with single internal spaces, apostrophes or hyphens. Use three uppercase `#RRGGBB` colours. Garment IDs are case-sensitive. No links, code, images, duplicate keys, stats, history or unknown fields. Enclosing directories and nested copies do not count. Unsupported files fall back to generation with a message. Only an outfit or source files are needed.

IDs below are the v1 allowlist. Display names use spaces and title case. The first eight head/body pairs retain the arcade cast in the order Pip, Bront, Spool, Mutex, Nix, Potato Man, Ashley, Michael. Each rig shares a visor anchor, two wrists, a pivot and a floor line. The tread rig rolls through walking frames.

| Slot | Accepted values |
| --- | --- |
| Head | `lop`, `ram`, `moth`, `duo`, `spark`, `spud`, `blossom`, `phones`, `halo`, `twin`, `crest`, `stack`, `bill`, `plume`, `bubble`, `quill` |
| Body | `runner`, `heavy`, `weaver`, `tank`, `rush`, `roaster`, `pilot`, `amp`, `orbit`, `spring`, `jet`, `crawler`, `barrel`, `slipstream`, `vessel`, `digger` |
| Gloves | `petal`, `piston`, `amp` available immediately. `frostbite` at level 4, `starfall` at level 8, `overdrive` from the weekly boss rotation |
| Finish | `enamel`, `lacquer`, `steel`, `alloy`, `ceramic`, `copper` |
| Armour / wear | `bare`, `bracers`, `plates` / `clean`, `rubbed`, `patina` |
| Colours | Three ordered swatches for shell, accent and trim. Free colour picker plus presets Sunrise, Lagoon and Arcade. Dusk and Comet are weekly boss rewards |
| Voice | `chirp`, `bass`, `buzz`, `silent`. Synthesised calls only |
| Win pose | `salute`, `bow`, `flex` available immediately. `spin` is a weekly boss reward. Reduced motion shows the last pose |
| Arcade special | `rollback`, `force-push`, `rebase`, `merge-lock`, `build-break`, `hot-potato`, `cherry-pick`, `power-chord` |
| Project special | `air-loop`, `deadlock`, `shard-split`, `hot-reload`, `backpressure`, `deploy-train`, `hook-shift`, `live-proxy` |

An imported reward stays with the outfit. It does not unlock the part for other fighters. Local edits win until you choose Edit, Reset and Save & Fight. If a browser adds a download suffix, rename the file to the exact lowercase name above.

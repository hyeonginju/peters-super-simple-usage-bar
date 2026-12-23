# Peter's Super Simple Usage Bar

One quiet line above the Claude Code prompt that shows how much of your plan limits is **left**.

```text
5H ━━━━━━━─ 88% 4h01   7D ━━━━──── 52% 2d20h   F ━━━━━━── 76%   ↻  ⚙
```

- **5H**: what is left of the 5-hour limit, and the time until it resets
- **7D**: what is left of the weekly limit, and the time until it resets
- **F**: what is left of the weekly Fable limit

The colors get deeper as less is left. A value that has not arrived, or cannot be read, shows as `–`, never as a guess.

It draws in the terminal and in the Code tab of the desktop app.

## Install

At the prompt of a Claude Code terminal session:

```text
/plugin install peters-super-simple-usage-bar --marketplace hyeonginju/peters-super-simple-usage-bar
```

From a shell:

```bash
claude plugin install peters-super-simple-usage-bar --marketplace hyeonginju/peters-super-simple-usage-bar
```

In the desktop app: click + next to the prompt box, then Plugins, Add marketplace with `hyeonginju/peters-super-simple-usage-bar`, then Add plugin.

## Buttons

- `↻` reads the limits again now. They also refresh after every reply and when a limit resets.
- `⚙` picks one of five styles: Bar, Group, Plain, Battery, Donut. The choice is kept for new sessions. In the terminal, Bar and Plain look the same.

## Where the numbers come from

Claude Code gives mods the 5-hour and weekly figures directly. It does not give them the Fable figure, so after each reply the mod starts your own `claude` command in the background for a second or two and asks it for the plan limits (`get_usage`). That request calls no model and uses none of your limits.

`get_usage` is not a documented mod API. If a Claude Code update changes it, F shows `–` while 5H and 7D keep working.

## Privacy

The mod reads no sign-in token, cookie, prompt or file, and sends nothing to its author or any third party. The only thing it stores is the style you picked. Claude Code itself contacts Anthropic to read your limits.

## Requirements

A Claude subscription with plan limits, and a Claude Code version that supports mods. Built and tested on 2.1.354 and 2.1.357 on macOS.

This is an independent project, not made or endorsed by Anthropic.

## License

MIT

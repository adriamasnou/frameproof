# Frameproof

**Code Olympics Winter 2026 · Precision**

A post-production team expects exactly 120 frames from a source reel. The conform contains 120 frames. One is missing. A different one appears twice. Frameproof finds both cuts and shows the rows that caused them.

## Try it in 30 seconds

Download and extract the source archive, then open **index.html** in a modern browser. It works offline. Select **Repeated** to see which clips share the frame. Load **Corrected cut** and the same count passes. Try **Skipped label** to see a precise repair suggestion. You can paste your own manifest and save an audit as JSON.

For the command line, use Node.js 22 or newer and a terminal in the project directory. There are no packages to install.

| Goal | Command |
|---|---|
| Run the complete test suite | `node --test test.js` |
| Inspect the intentionally damaged example | `node cli.js < demo.txt` |
| Save the machine-readable result | `node cli.js --json < demo.txt > report.json` |

Exit code **0** means exact coverage, **1** means valid input with coverage faults and **2** means invalid input. The supplied demo deliberately exits 1. Errors go to stderr with no partial result. The browser uses the same calculation as the CLI.

## Input contract

```text
@ 29.97df 00:00:58;00 00:01:02;02
A01 00:00:58;00 00:00:59;15
B01 00:00:59;16 00:01:00;23
C01 00:01:00;22 00:01:02;02
```

- The first nonblank line has four fields, `@ RATE IN OUT`. It declares the complete expected range on one source reel. Each following nonblank line has three fields, `ID IN OUT`. At least one clip is required. Rows can arrive in any order.
- IN is included. OUT is the first position after the clip. Both must be valid labels. Touching clips share zero frames. End must be strictly after start. Clipping to the expected range would hide errors, so outside material is reported separately.
- Separate fields with spaces or tabs. Use LF or CRLF. Each ID begins with an ASCII letter or digit and contains up to 32 ASCII letters, digits, periods, underscores or hyphens. IDs are case-sensitive and unique. No comments, commas, BOMs or control characters.
- Limit the input to 524,288 ASCII characters including line breaks, 10,001 physical lines, 128 characters per line excluding terminators and 5,000 clips. The CLI checks total size as it reads. A browser text area can normalise line endings before validation.
- Use two digits per field. Hours range from 00 to 23, minutes and seconds from 00 to 59. Prefix a label with `+1/` for the next timecode day. For example, at 24 fps the interval from `23:59:59:23` to `+1/00:00:00:00` holds one frame. Day 2 is outside the input domain.

| Exact rate token | Playback rate | Label frames | Separator before FF |
|---|---|---|---|
| 24, 25, 30, 50, 60 | As named | 00 to rate minus one | colon |
| 23.976 | 24000/1001 | 00–23 | colon |
| 29.97ndf | 30000/1001 | 00–29 | colon |
| 29.97df | 30000/1001 | 00–29 | semicolon |
| 59.94ndf | 60000/1001 | 00–59 | colon |
| 59.94df | 60000/1001 | 00–59 | semicolon |

Drop-frame numbering skips labels at the start of minutes 01–09 in each ten-minute block. At 29.97df the first valid frame in those minutes is 02. At 59.94df it is 04. Every real frame is still counted. The high-rate convention here uses a separate display number for every frame. [SMPTE ST 12-1, sections 5 and 6](https://pub.smpte.org/doc/st12-1/20140220-pub/st0012-1-2014.pdf#page=9) describes the underlying timing and frame pairs. A timecode day is a label rollover and can differ from 24 hours of elapsed time.

## Reading the evidence

The example has a one-frame gap at `00:00:59;15` and an overlap at `00:01:00;22` between B01 and C01. Move B01’s IN one position earlier and its OUT one position earlier. The two faults disappear. A real decision to trim or restore footage requires inspecting the source.

The JSON uses zero-based integer frame offsets from day 0 and one-based source line numbers. Each span is half-open and has a constant coverage depth. The log preserves boundaries even when the contributing clips change without a change in depth. Empty space outside the declared range is omitted.

- **Missing** counts expected positions with depth zero.
- **Repeated** counts the extra copies inside the range. Three copies add two.
- **Outside** counts every copy beyond the limits, including overlaps there.
- **Supplied = target − missing + repeated + outside.** The checker verifies this identity on every run. Only zero for all three fault counts passes.

The canvas compresses long reels to the available pixels. Use the log or JSON for exact boundaries. A witness shows up to twelve overlapping rows and the total depth. The export retains all rows. It can contain private clip IDs, so review it before sharing.

## Why these choices

**timecode.js** maps labels to integer positions by subtracting skipped numbers. The inverse uses a full first minute and nine shorter ones per block. Playback seconds use a separate rational calculation with BigInt, rounded half-up to milliseconds. The largest possible sum of clip lengths is below 52 billion, safely inside the exact integer range of Number.

**audit.js** adds +1 at every IN and −1 at every OUT, retains the expected boundaries and sorts the distinct positions. At each position it applies the combined change before inspecting the interval to the right. This makes coincident edges order independent. Sorting dominates at O(n log n) time. Space is O(n) even for a reel with millions of frames. A requested witness costs one O(n) scan. Storing every overlapping ID on every interval would allow quadratic memory use.

**cli.js** and **ui.js** present the same result. Editing clears the last export to prevent stale reports. There is no upload, account, analytics or remote dependency.

## What the tests challenge

The test suite walks every minute boundary on all ten clocks independently, checks every real position in one full ten-minute pattern at both drop rates, rejects skipped labels and verifies 1,000 deterministic short reels against a frame-by-frame histogram. It exercises order reversal, touching cuts, missing ends, disjoint footage, multiple copies outside the target, midnight rollover and malformed input. It also checks size limits, 5,000 nested clips, CLI exit codes, stdout and JSON equivalence. The automated test command covers the engine and CLI. Browser layout and interaction were checked separately in offline Chrome.

## Scope

This tool validates a declared coverage plan for one continuous source track. It cannot inspect image data, detect wrong pictures carrying valid labels, enforce edit order or infer intended dissolves. Multi-reel EDLs, tracks with deliberate layering, speed changes, variable frame rates, interlaced field metadata and binary timecode decoding are outside scope. Convert these to separate constant-rate coverage manifests before using it.

## AI disclosure

OpenAI Codex designed and generated the implementation, tests, interface and documentation with AI assistance throughout. A separate Codex agent independently checked the arithmetic and found a line-count boundary case. The fix and a regression test are included. No customer footage or private production records were used. All examples are synthetic.

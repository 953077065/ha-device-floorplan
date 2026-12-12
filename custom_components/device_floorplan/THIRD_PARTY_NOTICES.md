# Re-Shape (floorplan geometry engine)

The Floorplan Editor's room reading (Auto-Shape) is **Re-Shape**, by John Kotrolos, Copyright 2026, licensed under the
Apache License, Version 2.0: see `LICENSE-ReShape` and `NOTICE` in this folder. Its source is `src/reshape/` in the
repository. The rest of Device Floorplan is MIT licensed.

# Third-party data in dkb.json (Device Knowledge Base)

`dkb.json` is generated at development time by `tools/dkb/build.py`. Parts of it are derived from:

- **Zigbee2MQTT device definitions** (`zigbee-herdsman-converters`): Zigbee model IDs mapped to a device kind, derived from the definitions' descriptions. MIT License, Copyright (c) 2018 Koen Kanters. The definitions are read as text; no code from the package is shipped or run.
- **Home Assistant translations**: the names of entity domains and device classes in 12 languages. Apache License 2.0, Copyright Home Assistant contributors.
- **Matter device-type names**: the names of standard device types (for example "Laundry Washer"), used as reference vocabulary only. Matter is a trademark of the Connectivity Standards Alliance.

MIT License (Zigbee2MQTT / zigbee-herdsman-converters), as shipped with the package:

```
MIT License

Copyright (c) 2018 Koen Kanters

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

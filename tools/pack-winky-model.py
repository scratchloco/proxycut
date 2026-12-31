"""Packs WinkyUpscaler 2 Fast for the graphics chip. Needs numpy.

  python3 tools/pack-winky-model.py WinkyUpscaler2-Fast_x4.safetensors src/upscale/winky.bin

The input is weights/WinkyUpscaler2-Fast_x4.safetensors from https://github.com/zyromay/WinkyUpscaler-2
(Apache 2.0).

The output is 16-bit floats, four at a time, in the order that src/upscale/winky.ts reads them. A layer has its
weights by output group, position, input group and input channel, then the bias. A group is four channels.
"""

import json
import struct
import sys

import numpy as np


def read(path):
    with open(path, "rb") as file:
        header = json.loads(file.read(struct.unpack("<Q", file.read(8))[0]))
        data = file.read()
    model = {}
    for name, about in header.items():
        if name == "__metadata__":
            continue
        if about["dtype"] != "F32":
            raise ValueError(f"{name} is {about['dtype']}, not F32")
        start, end = about["data_offsets"]
        model[name] = np.frombuffer(data[start:end], "<f4").reshape(about["shape"])
    return model


def fill(values, axis):
    """Adds zeros until the channels come in groups of four."""
    missing = [(0, 0)] * values.ndim
    missing[axis] = (0, -values.shape[axis] % 4)
    return np.pad(values, missing)


def pack(weight, bias):
    weight = fill(fill(weight, 0), 1)
    outputs, inputs, taps = weight.shape[0] // 4, weight.shape[1] // 4, weight.shape[2] * weight.shape[3]
    by_group = weight.reshape(outputs, 4, inputs, 4, taps).transpose(0, 4, 2, 3, 1)
    return [by_group.ravel(), fill(bias, 0)]


def pack_each(weight, bias):
    """For a layer where every channel only looks at itself."""
    channels, _, *taps = weight.shape
    return [weight.reshape(channels // 4, 4, np.prod(taps)).transpose(0, 2, 1).ravel(), bias]


def by_corner(values):
    """The model lists the 2 x 2 larger pixels channel by channel. This lists them pixel by pixel."""
    return values.reshape(-1, 4, *values.shape[1:]).swapaxes(0, 1).reshape(values.shape)


def halve(weight):
    """The model makes 4 x 4 pixels from each one. Averaging them in pairs gives a cleaner 2 x 2, and since that is
    only a sum, the 3 x 3 weights become 4 x 4 ones that do both."""
    wide = np.zeros((*weight.shape[:2], 4, 4), "f4")
    for y in range(2):
        for x in range(2):
            wide[:, :, y : y + 3, x : x + 3] += weight / 4
    return wide


def main(source, target):
    model = read(source)
    unused = set(model)

    def layer(name):
        unused.difference_update((f"{name}.weight", f"{name}.bias"))
        return model[f"{name}.weight"], model[f"{name}.bias"]

    parts = pack(*layer("head")) + pack(*layer("to_half"))
    for block in range(7):
        trunk = f"trunk.{block}"
        parts += pack_each(*layer(f"{trunk}.dw"))
        for name in ("value", "gate", "down", "local.fused", "mix"):
            parts += pack(*layer(f"{trunk}.{name}"))
    parts += pack(*map(by_corner, layer("to_full.0")))
    parts += pack(*layer("post.0.a.fused")) + pack(*layer("post.0.b.fused"))
    parts += pack(*map(by_corner, layer("up.0"))) + pack(*map(by_corner, layer("up.3")))
    weight, bias = layer("tail")
    parts += pack(halve(weight), bias)
    if unused:
        raise ValueError(f"Not packed: {sorted(unused)}")
    np.concatenate(parts).astype("<f2").tofile(target)


main(*sys.argv[1:])

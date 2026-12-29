"""Packs the upscaling model for the graphics chip. Needs numpy.

  python3 tools/pack-upscale-model.py realesr-general-x4v3.pth src/upscale/model.bin

The input is realesr-general-x4v3.pth from the Real-ESRGAN v0.2.5.0 release on GitHub (BSD 3-Clause).

The output is 16-bit floats, four at a time, one layer after another. A layer has the 3 x 3 weights by
output group, position, input group and input channel, then the bias, then the slope for negative values
(left out on the last layer). A group is four channels.
"""

import collections
import pickle
import sys
import zipfile

import numpy as np


class Reader(pickle.Unpickler):
    """Reads only plain numbers, so a changed file cannot run code."""

    def __init__(self, archive, root):
        super().__init__(archive.open(f"{root}/data.pkl"))
        self.archive, self.root = archive, root

    def find_class(self, module, name):
        if name == "OrderedDict":
            return collections.OrderedDict
        if name == "_rebuild_tensor_v2":
            return lambda data, offset, size, *_: data[offset : offset + int(np.prod(size))].reshape(size)
        if name == "FloatStorage":
            return "f4"
        raise pickle.UnpicklingError(f"Unexpected {module}.{name}")

    def persistent_load(self, item):
        return np.frombuffer(self.archive.read(f"{self.root}/data/{item[2]}"), dtype=item[1])


def groups_of_four(count):
    return (count + 3) // 4


def pack(weight, bias, slope):
    outputs, inputs = groups_of_four(weight.shape[0]), groups_of_four(weight.shape[1])
    padded = np.zeros((outputs * 4, inputs * 4, 3, 3), "f4")
    padded[: weight.shape[0], : weight.shape[1]] = weight
    by_group = padded.reshape(outputs, 4, inputs, 4, 9).transpose(0, 4, 2, 3, 1)
    return [by_group.ravel(), bias] + ([] if slope is None else [slope])


def main(source, target):
    with zipfile.ZipFile(source) as archive:
        root = next(name for name in archive.namelist() if name.endswith("data.pkl")).rsplit("/", 1)[0]
        model = Reader(archive, root).load()["params"]
    parts = []
    for layer in range(33):
        parts += pack(model[f"body.{2 * layer}.weight"], model[f"body.{2 * layer}.bias"], model[f"body.{2 * layer + 1}.weight"])
    # The model makes 4 x 4 pixels from each one. Averaging them in pairs gives a cleaner 2 x 2, and since
    # that is only a sum, it can be done once here.
    halve = lambda values: values.reshape(3, 2, 2, 2, 2, *values.shape[1:]).mean(axis=(2, 4)).reshape(12, *values.shape[1:])
    parts += pack(halve(model["body.66.weight"]), halve(model["body.66.bias"]), None)
    np.concatenate(parts).astype("<f2").tofile(target)


main(*sys.argv[1:])

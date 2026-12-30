"""
How models/cutout.onnx was made. Not part of the build: run it only to remake
the file.

    pip install onnx numpy
    python scripts/build-cutout-model.py <original.onnx> models/cutout.onnx

The original is onnx/model.onnx from huggingface.co/studioludens/birefnet-lite-512
at commit 962e67969ec6acec9c19fab76acee4f5e22e990c (BiRefNet_lite, MIT licence).
It works, but needs more than the 2 GB of memory our server has, so:

1. Its 20 deformable convolutions, each spelled out as some 70 basic steps that
   copy the image 49 times over, become the runtime's own DeformConv.
2. Weights are kept as 8-bit numbers with a scale per row, a quarter of the
   size. They become ordinary floats again when the model loads.
"""

import re
import sys

import numpy as np
import onnx
from onnx import TensorProto, helper, numpy_helper

source, target = sys.argv[1:]
model = onnx.load(source)
graph = model.graph

# 1. Deformable convolutions
prefixes = sorted({m.group(1) for n in graph.node if (m := re.match(r"(.*/atrous_conv/)", n.name))})
users = {}
for n in graph.node:
    for name in n.input:
        users.setdefault(name, []).append(n)
swapped = {}
for prefix in prefixes:
    named = {n.name[len(prefix):]: n for n in graph.node if n.name.startswith(prefix)}
    conv = named["Conv"]
    kernel = list(next(a.ints for a in conv.attribute if a.name == "kernel_shape"))
    (last,) = [n for n in named.values() if any(not c.name.startswith(prefix) for o in n.output for c in users.get(o, []))]
    swapped[last.name] = helper.make_node(
        "DeformConv",
        [named["offset_conv/Conv"].input[0], conv.input[1], named["offset_conv/Conv"].output[0], "", named["Mul"].output[0]],
        [last.output[0]],
        name=prefix + "DeformConv",
        kernel_shape=kernel,
        pads=[k // 2 for k in kernel] * 2,
    )
nodes = [swapped.get(n.name, n) for n in graph.node]

# Drop everything that no longer leads to the answer.
wanted = {o.name for o in graph.output}
kept = []
for node in reversed(nodes):
    if wanted.intersection(node.output):
        kept.append(node)
        wanted.update(node.input)
kept.reverse()

# 2. Weights
weights, unpack = [], []
for tensor in graph.initializer:
    if tensor.name not in wanted:
        continue
    value = numpy_helper.to_array(tensor)
    if value.dtype != np.float32 or value.ndim < 2 or value.size < 1024:
        weights.append(tensor)
        continue
    scale = np.abs(value).max(axis=tuple(range(1, value.ndim)), keepdims=True) / 127
    scale[scale == 0] = 1
    name = tensor.name
    weights += [
        numpy_helper.from_array(np.rint(value / scale).astype(np.int8), name + ".q"),
        numpy_helper.from_array(scale.astype(np.float32), name + ".s"),
    ]
    unpack += [
        helper.make_node("Cast", [name + ".q"], [name + ".f"], to=TensorProto.FLOAT),
        helper.make_node("Mul", [name + ".f", name + ".s"], [name]),
    ]

small = helper.make_graph(unpack + kept, "cutout", graph.input, graph.output, weights)
onnx.save(helper.make_model(small, opset_imports=[helper.make_opsetid("", 19)], ir_version=9), target)
print(f"{len(prefixes)} deformable convolutions, {len(graph.node)} steps down to {len(small.node)}")

"""Bound the temporary SAM attention bias without splitting or cropping the image."""

import sys
from types import MethodType


def enable_bounded_attention(model):
    import torch

    sam = model.model.sam_model
    for block in sam.blocks:
        if block.window_size:
            continue
        attention = block.attn
        relative_position = sys.modules[
            type(attention).__module__
        ].add_decomposed_rel_pos

        def forward(self, image, relative_position=relative_position):
            batch, height, width, _ = image.shape
            length = height * width
            qkv = self.qkv(image).reshape(batch, length, 3, self.num_heads, -1)
            query, key, value = qkv.permute(2, 0, 3, 1, 4).unbind()
            rh, rw = relative_position(
                query.reshape(-1, length, query.size(-1)),
                self.rel_pos_h,
                self.rel_pos_w,
                (height, width),
                (height, width),
            )
            rh = rh.reshape(batch, self.num_heads, length, height, 1)
            rw = rw.reshape(batch, self.num_heads, length, 1, width)
            result = torch.empty_like(query)
            # Every query still attends to all 16,384 keys in their original order.
            for start in range(0, length, 64):
                part = slice(start, start + 64)
                bias = (rh[:, :, part] + rw[:, :, part]).flatten(-2)
                result[:, :, part] = torch.nn.functional.scaled_dot_product_attention(
                    query[:, :, part], key, value, attn_mask=bias
                )
            return self.proj(result.transpose(1, 2).reshape(batch, height, width, -1))

        if attention.use_rel_pos:
            attention.forward = MethodType(forward, attention)

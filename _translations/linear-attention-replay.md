---
title: "为什么你的线性注意力实验有可能无法精确复现？"
description: "我们在尝试精确复现一个预训练实验的过程中，尽管开启了deterministic mode，并保持了数据、配方不变，仍然发现存在逐位不一致的梯度，且这种误差会最终影响模型loss spike的复现。"
date: 2026-12-15
lang: zh-CN
tags: [pretrain, linear-attention, infra, triton]
translation_key: linear-attention-replay
---

> **TL;DR**<br>
> 我们在尝试精确复现一个预训练实验的过程中，尽管开启了deterministic mode，并保持了数据、配方不变，仍然发现存在逐位不一致的梯度，且这种误差会最终影响模型loss spike的复现。经过逐层定位，我们发现 FLA 的 L2Norm 算子在确定性模式下仍然使用 Triton Autotuning，不同的内核配置可能改变浮点归约顺序。我们复现并修复了这一问题，在测试范围内实现了 L2Norm 前向和反向的逐位一致，同时基本保持了原始性能。

## 消失的Loss Spike

我们在排查一次使用了Linear attention的预训练过程中发生的loss spike时，为了定位发生spike时具体发生了什么，我们保持训练代码库、模型、优化器状态、RNG状态等不变后按照原顺序重放了同一批数据，但在相同的位置原先产生的loss spike消失不见了。为了定位在哪一步出现了误差，我们顺着前向和反向的方向对照了两条训练轨迹第一次产生数值差异的位置。

我们发现梯度在第一个 `optimizer.step()` 前就已经不同了。由于第一步逐token loss在两次训练中一致，所以我们将排查重点放到了反向中。我们在第一次反向传播的倒数第一个Linear attention block观察到了梯度的差异。因此我们拆开了这个Linear attention block内部的参数梯度，对比各个组件的梯度是否一致

| 参数路径              | 梯度是否一致 |
| ----------------- | :----: |
| Output projection | ✅      |
| Output gate       | ✅      |
| V projection      | ✅      |
| 其他门控参数            | ✅      |
| **Q projection**  | ❌      |
| **K projection**  | ❌      |
| **Q/K 对应的短卷积**    | ❌      |

注意到Q和K的梯度都有问题，而V没有。因此Q和K都经过的L2norm就成了重点怀疑对象。

我们去阅读了FLA的L2Norm源代码，发现反向内核上有这样一个装饰器

```python
@fla_cache_autotune(
    configs=[
        triton.Config({"BT": BT}, num_warps=num_warps)
        for num_warps in [1, 2, 4, 8, 16]
        for BT in [8, 16, 32, 64, 128]
    ],
    key=["D"],
)
```

同时，内核内部包含浮点规约

```python
tl.sum(b_dy * b_y, 1)
```

我们意识到可能是因为两次训练采用了不同的Triton配置，导致即便所有输入完全一致，L2norm的反向传播也可能给出不一样的梯度。

## 为什么这会导致反向梯度的差异？

对于一行输入 <span class="math"><i>x</i></span>，L2norm 前向保存逆范数 <span class="math"><i>r</i></span> 和归一化结果 <span class="math"><i>y</i></span>，反向在收到上游梯度 <span class="math"><i>g</i></span> 后计算

<div class="equation" role="math"><span><i>dx</i> = <i>r</i> (<i>g</i> − <i>y</i> <span class="sigma">∑</span><sub>i</sub> <i>g</i><sub>i</sub> <i>y</i><sub>i</sub>).</span></div>

其中 <span class="math"><span class="sigma">∑</span><sub>i</sub> <i>g</i><sub>i</sub> <i>y</i><sub>i</sub></span> 是沿着一行的列做的 FP32 规约。问题在于：**Triton 配置决定了这个规约的加法顺序，而浮点加法不满足结合律。**

为什么一行内部的加法顺序会发生改变？`BT` 名义上只是“一次处理多少行”，但它会改变编译器给每个线程（lane）分配数据的方式。我们在 SM90 / Triton 3.6.0 上离线编译了两种配置：对宽度为 64 的 FP32 行，`BT=8` 时 32 个 lane 每个负责 2 个元素，`BT=128` 时 16 个 lane 每个负责 4 个元素。每个 lane 先把自己负责的元素加起来，再和其他 lane 交换部分和。数据分配变了，相加的顺序也变了。而我们都知道，浮点加法不满足结合律，因此在这一步计算出现了偏差，而反向传播会导致这部分误差累计，进而影响整个训练轨迹。

那么为什么两次使用的配置会发生不一致？这是因为autotune会对各种预先给定的配置进行测速，选择测速最优的那个。在两次独立的run时，即使在同一张 GPU 上，不同运行期间的实际执行状态和计时噪声也可能造成测速结果的波动。当多个候选配置的性能十分接近时，这些微小的波动就可能改变候选配置的排名，进而在不同的run里选择了不一样的配置。我们查看了Triton autotune生成的测速缓存，发现在同一张GPU上，四次测速的结果存在差异

| Configuration | Run 1     | Run 2     | Run 3     | Run 4     |
| ------------- | --------: | --------: | --------: | --------: |
| BT=16, W=8    | **5.984** | **5.952** | 6.144     | 6.176     |
| BT=8, W=8     | 6.144     | 5.984     | 6.080     | **5.984** |
| BT=16, W=16   | 6.016     | 6.144     | **6.016** | 6.016     |

> *四次Run在同一张卡上不同配置的Kernel latency (μs)*

因此，开启了autotune的backward哪怕控制所有配置不变，依然有可能存在计算上的差异。但为什么开启了deterministic mode之后仍然有这个问题呢？当Megatron传入了 `--deterministic-mode` 后，这份配置就被Pytorch保存为了一个全局状态。PyTorch 的确定性模式通过全局状态控制支持该机制的算子。第三方自定义算子也可以通过 `torch.are_deterministic_algorithms_enabled()` 查询这一状态，并自行选择确定性的执行路径。我们所检查的 FLA L2Norm 实现没有在前向和反向的 Kernel 启动逻辑中检查这一状态，因此开启 PyTorch 的确定性模式后，Triton 仍然会按照原有逻辑进行 Autotuning，最终导致了这一步反向的差异。在同一进程内，缓存已经预热，每次都复用同一个编译好的内核，所以循环重复调用往往每次都能对上，但从checkpoint重启的新进程如果选到了另一个配置，那么梯度就会在第一步的时候出现差异。

我们同时也注意到，在L2Norm上的这一问题不仅影响我们使用的Linear Attention。经过我们的排查，这个L2Norm算子同时还直接影响了以下组件

> 注意，以下分析仅通过静态代码查询了调用了该L2Norm实现的组件，并没有运行完整的一致性测试。

**第一类：直接在Attention 算子内部调用**

| 组件 | 归一化对象 | 触发条件 |
|---|---|---|
| GatedDeltaNet | Q、K | 默认 Chunk 训练路径 |
| GatedDeltaNet2 | Q、K | 默认 Chunk 训练路径 |
| Kimi Delta Attention | Q、K | 默认 Chunk 训练路径 |
| DeltaNet | Q、K | `qk_norm='l2'`，默认开启 |
| MomentumDeltaNet | Q、K、P | `qk_norm='l2'`，默认开启 |
| GatedDeltaProduct | Q、K | 默认 Chunk 训练路径 |
| Comba | Q、K、P | 默认 Chunk 训练路径 |
| PrecondGatedDeltaNet | Q、K | 默认 Chunk 训练路径 |
| PrecondKDA | Q、K | Chunk 路径强制开启 |
| MesaNet | Q、K | 训练及解码路径 |

**第二类：通过其他Attention间接调用**

| 组件 | 依赖路径 |
|---|---|
| IsoKDN | IsoKDN → KDA → L2Norm |
| Mixture of Memories（MoM） | MoM → GatedDeltaNet → L2Norm |
| GatedSlotAttention2（GSA2） | GSA2 → Gated Oja Rule 2 / GDN2 → L2Norm |

**第三类：直接在Python层调用L2Norm**

| 组件 | 归一化对象 | 触发条件 |
|---|---|---|
| GatedKalmaNet | Q、K | 直接调用 |
| PaTH Attention | W | 直接调用 |
| RWKV-7 | 缩放后的 K | `fuse_norm=True`，模型配置默认开启 |

由此影响的可能还包括一些开源模型：

| 模型 | Linear Attention 架构 |
|---|---|
| Qwen3-Next | Gated DeltaNet |
| Qwen3.5 | Gated DeltaNet  |
| Qwen3.5-MoE | Gated DeltaNet  |
| Kimi Linear | Kimi Delta Attention  |

实际训练中会不会遇到这个问题，取决于训练框架最终调用了哪一份 L2Norm 实现。如果我们直接用 FLA 提供的 Attention Layer 搭建模型，表中大部分组件在默认训练配置下都会调用这份 L2Norm。

以 Qwen3.5 为例，Hugging Face Transformers 在调用 [`chunk_gated_delta_rule`](https://github.com/huggingface/transformers/blob/v5.4.0/src/transformers/models/qwen3_5/modeling_qwen3_5.py#L585-L595) 时显式传入了 `use_qk_l2norm_in_kernel=True`。当 [Transformers 选用 FLA](https://github.com/huggingface/transformers/blob/v5.4.0/src/transformers/models/qwen3_5/modeling_qwen3_5.py#L496) 并走到上述 Triton 实现时，即使开启了 PyTorch 的确定性模式，重放时仍有可能因为 Autotuning 选中了不同的配置而产生梯度差异。[Kimi Linear 的官方实现](https://huggingface.co/moonshotai/Kimi-Linear-48B-A3B-Instruct/blob/main/modeling_kimi.py) 在调用 FLA 的 `chunk_kda` 时也开启了 Q、K 归一化。

在 Megatron 里，即使使用相同的训练参数，框架版本也会影响结果。以 Gated DeltaNet 为例，在 Megatron Core 0.19.0 中，开启 `--deterministic-mode` 后，[Gated Delta Rule 的主体计算](https://github.com/NVIDIA/Megatron-LM/blob/core_v0.19.0/megatron/core/ssm/gated_delta_net/gdn.py#L59-L62) 已经切换到了 PyTorch 实现。但在进入这一步之前，[Q 和 K 的归一化](https://github.com/NVIDIA/Megatron-LM/blob/core_v0.19.0/megatron/core/ssm/gated_delta_net/common.py#L410-L411) 仍然调用了 FLA 的 L2Norm。

在 [Megatron Core 0.20.0](https://github.com/NVIDIA/Megatron-LM/blob/core_v0.20.0/megatron/core/ssm/gated_delta_net/common.py#L477-L479) 中，确定性模式下的 Q、K 归一化也改用了 [PyTorch 实现](https://github.com/NVIDIA/Megatron-LM/blob/a98aed553e25b4e86c59f50be54ac0ea4227b442/megatron/core/ssm/gated_delta_net/common.py#L59-L87)，从而避开了 FLA 的 L2Norm Autotuning。

```python
if self.use_qk_l2norm:
    normalize = torch_l2norm if self.config.deterministic_mode else l2norm
    query_key = normalize(query_key.contiguous())
```

那么，我们能否直接在 FLA 内部解决这个问题，同时保留 Triton Kernel 的执行效率？

## 如何修复这一问题，并为L2Norm设计确定性的内核启动策略？

明确了问题的核心之后，修复就变得很容易了。只需要在每次前向和反向的时候都读取 `torch.are_deterministic_algorithms_enabled()`。开关关闭时，FLA保持原有行为，开启时，调用一份固定的配置，只需要这个配置仅依赖固定的输入，那么前向和反向在开启deterministic mode后的多次run一致性就可以得到保证了。

我们借鉴Pytorch原生确定性算子的处理方式，使用一个启发式规则来筛选配置。当我们选择启发式规则的时候，主要考虑了三件事：

1. 尽量充分利用GPU资源
2. 避免单个计算块过大，造成寄存器压力
3. 尽量继承FLA已有的设计，减少新引入的参数

FLA中在L2Norm中规定了一系列valid的`BT`和`num_warps`组合

```python
BT_LIST = [8, 16, 32, 64, 128]
NUM_WARPS = [1, 2, 4, 8, 16]
```

且根据输入宽度D设计了两种不同的内核

| 输入宽度    | 内核                | 工作方式   |
| ------- | ----------------- | ------ |
| D ≤ 512 | Multi-row kernel  | 每次处理多行 |
| D > 512 | Single-row kernel | 每次处理一行 |

我们的思路是尽量让每一个Tile处理相近数量的元素。对于BD，我们会向上取2的幂；如果固定BT，那么随着输入宽度增加，每一个Tile需要处理的元素数量也会线性增加，可能带来较大的寄存器压力。因此我们希望

<div class="equation" role="math"><span><i>BT</i> × <i>BD</i> ≈ <i>C</i></span></div>

其中C为每一个Tile的元素预算。我们希望这个预算尽可能保守，同时保证所有多行内核支持的输入宽度都至少存在一个合法候选。对于最宽的一行，这个下限是 <span class="math">8 × 512 = 4096</span>，所以有

```python
BD = next_power_of_two(D)
BT = min(128, 4096 // BD) if D <= 512 else 1
```

而num_warp的选择借鉴了FLA中Gated LayerNorm的启发式规则

```python
num_warps = min(8, max(1, BT * BD // 256))
```

最终经过我们的启发式规则，可以生成配置表

| D    | BD   | BT  | Tile 元素数 | num_warps |
| ---: | ---: | ---: | -------: | --------: |
| 8    | 8    | 128 | 1024     | 4         |
| 16   | 16   | 128 | 2048     | 8         |
| 32   | 32   | 128 | 4096     | 8         |
| 64   | 64   | 64  | 4096     | 8         |
| 96   | 128  | 32  | 4096     | 8         |
| 128  | 128  | 32  | 4096     | 8         |
| 256  | 256  | 16  | 4096     | 8         |
| 512  | 512  | 8   | 4096     | 8         |
| 1024 | 1024 | 1   | 1024     | 4         |

## 验证修复的有效性和效率影响

我们在单张 NVIDIA H100 GPU 上，使用合成输入对 L2Norm 算子的确定性、数值正确性及执行效率进行验证。

| Environment | Version |
|---|---|
| GPU | NVIDIA H100 80GB HBM3 |
| NVIDIA Driver | 575.57.08 |
| CUDA | 12.8 |
| PyTorch | 2.11.0 |
| Triton | 3.6.0 |
| FLA Baseline | [e093346f](https://github.com/fla-org/flash-linear-attention/tree/e093346fe41fc498fbbbb8480f48023f98af151e) |
| FLA Patched | [72272f24](https://github.com/FDULeolu/flash-linear-attention/tree/72272f2444f3610a88cecc549b160e6c1c22bd88) |
| Random seed | 42 |
| Epsilon | <span class="math">10<sup>−6</sup></span> |

### Determinism

为了独立验证前向和反向的确定性，我们设计了两组受控实验。

| | Experiment A | Experiment B |
|---|---|---|
| 实验目的 | 完整前后向重放 | 独立反向重放 |
| Input shape | 1,025 × 64 | 16,385 × 64 |
| Dtype | FP32 | BF16、FP16、FP32 |
| 固定输入 | <span class="math"><i>x</i>, <i>g</i></span> | <span class="math"><i>y</i>, <i>r</i>, <i>g</i></span> |
| 比较结果 | <span class="math"><i>y</i>, <i>r</i>, <i>dx</i></span> | <span class="math"><i>dx</i></span> |
| Process 1 | BT=8, W=8 | BT=8, W=8 |
| Process 2 | BT=128, W=8 | BT=128, W=8 |
| 比较标准 | Bitwise equality | Bitwise equality |

在两个独立进程中，我们通过 FLA 的配置文件提供不同的候选配置，以模拟不同的 Autotuning 历史。

实验 A 允许两个进程分别计算自己的前向结果。实验 B 使用统一的 FP32 参考计算生成反向输入，并将归一化输出转换到被测精度，从而排除前向计算差异的影响。

{% include linear-attention-replay.liquid %}

实验结果说明之前我们的修复成功实现了反向在多次run中的一致性。

### Numerical Accuracy

我们对新算子的数值准确性进行了测试

| Test | Passed |
|---|---:|
| L2Norm and configuration-cache tests | 34/34 |
| L2Norm tests under strict determinism | 23/23 |
| Selected downstream operator tests | 4/4 |
| Additional bitwise reproducibility sweep | 85/85 |
| Additional numerical accuracy sweep | 84/85 |

唯一没有通过的精度检查为宽度等于1时的BF16输入梯度。原始实现和修改后的实现均产生了相同的误差，因此我们在测试范围内未观察到此次修改引入的新的数值精度差异。

### Performance

为评估固定配置带来的性能影响，我们选择了 16 组不同的输入形状和数据精度，对 L2Norm 前向和反向的总执行时间进行测试。

- 两个实现均开启确定性模式。
- 移除手动配置覆盖，允许原始实现正常执行 Autotuning。
- 使用相同的输入和上游梯度。
- 使用 Triton 的 `do_bench_cudagraph` 进行 CUDA Graph Replay 测速。
- 两个实现均完成预热，排除首次编译和调优开销。
- 交替改变执行顺序，共进行三轮独立测速，对每轮中位数再次取中位数。

<figure id="latency">
  <a href="../../../assets/blog/linear-attention-replay/latency-zh.svg"><img src="../../../assets/blog/linear-attention-replay/latency-zh.svg" width="960" height="612" alt="16 组输入形状和精度的延迟变化范围为 −34.99%（BF16，8,192 × 513）至 +7.51%（FP32，2,049 × 3）。"></a>
  <figcaption><strong>图 1.</strong> 在一块 H100 上开启确定性模式，用 CUDA Graph 回放测量 L2Norm 前向和反向传播的总延迟。图中为相对原始实现的变化，阴影表示 ±1% 的范围。</figcaption>
</figure>

在 16 组测试中，9 组延迟变化位于 ±1% 以内，所有测试的相对延迟变化中位数为 +0.05%，范围为 −34.99% 到 +7.51%。

关闭确定性模式后，全部 16 组 CUDA Graph 测试的延迟变化均位于 ±1% 以内。

这些结果表明，在测试的硬件及输入范围内，该启发式策略基本保留了原始算子的执行效率。

### 大规模预训练中的精确复现

为了验证修复后能否精确复现训练轨迹，我们在一次大规模预训练中开启了确定性模式（deterministic mode），多次重放同一段训练，并逐步对比重放与原始训练的 loss。

如图 2 所示，修复前，原始训练和重放的 loss 在第 2005 步相同，从第 2006 步开始出现差异。修复后，每次重放都精确复现了原始训练中每一步的 loss。

<figure id="replay-loss">
  <a href="../../../assets/blog/linear-attention-replay/replay-loss-zh.svg"><img src="../../../assets/blog/linear-attention-replay/replay-loss-zh.svg" width="960" height="600" alt="修复前，loss 绝对差在第 2008 步达到峰值，约为 2.72 × 10⁻⁵。修复后，第 2005 至 2012 步的差值均为零。"></a>
  <figcaption><strong>图 2.</strong> 大规模预训练中，原始训练与重放在每一步的 loss 绝对差。修复前后均开启了确定性模式。</figcaption>
</figure>

最初排查 loss spike 时，我们发现，尽管第一步的 loss 完全相同，反向梯度却已经出现了差异。因此，这次我们还逐步核对了前向激活和反向梯度。修复后，多次独立运行中每一步的前向激活和反向梯度均完全一致。

## 总结

我们在尝试精确复现一次预训练实验时，发现现有FLA中的L2Norm算子存在多次同配置实验无法精确复现的问题。我们尝试复现并修复了这个问题，并证明我们的修复方案有效，且不引入额外的误差和显著的时间开销。

我们已向 FLA 提交了这项修复，详见 [PR #2158](https://github.com/fla-org/flash-linear-attention/pull/2158)。

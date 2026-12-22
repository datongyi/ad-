"""Complete synthetic workbench responses with independently known totals."""


def scd_answers():
    return {f's{i}': '经常' if i in (3, 4, 6) else '是' for i in range(9)}


def moca_answers():
    # 1 + 0 + 6 + 2 + 3 + 1 + 3 + 4 + 1 + 2 = 23. Only free recall counts.
    return {
        'exec': '完全按顺序', 'fluency': 1, 'pay': 2, 'att.white': 1, 'att.black': 2,
        **{f'{key}.{i}': '命中' for key, n in (
            ('imm0', 5), ('imm1', 5), ('abstract', 3), ('visual', 10), ('name', 4)) for i in range(n)},
        **{f'ori.{i}': '正确' for i in range(6)},
        **{f'delay.{i}': '自由找回' if i == 0 else '分类提示后找回' for i in range(5)},
    }


def cdr_answers():
    return {
        'cdr.family': '近期功能有变化', 'cdr.self': '日常安排正常',
        **{f'cdr.basis{i}': '复核访谈记录' for i in range(6)},
        **{f'cdr.{i}': v for i, v in enumerate((0, .5, 1, 0, 0, 0))},
    }


def adas_answers():
    return {
        **{f'q1.{r}.{i}': '能回忆' for r in range(3) for i in range(10)},
        **{f'q7.{r}.{i}': '回答正确' for r in range(3) for i in range(24)},
        **{f'remind.{r}': 0 for r in range(3)},
    }

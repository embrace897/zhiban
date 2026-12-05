"""中文二元词片段检索。无向量模型；返回可定位的原文，避免只截取资料开头。"""
import re


def terms(query):
    query = query.lower()
    tokens = set(re.findall(r'[a-z0-9]{2,}', query))
    tokens.update(query[i:i+2] for i in range(len(query)-1)
                  if all('\u4e00' <= c <= '\u9fff' for c in query[i:i+2]))
    return tokens


def passage(content, query, size=800):
    tokens = terms(query)
    windows = [(start, content[start:start+size]) for start in range(0, max(1, len(content)), size//2)]
    def score(item):
        lowered = item[1].lower()
        return sum(min(lowered.count(token), 3) for token in tokens)
    start, excerpt = max(windows, key=lambda item: (score(item), -item[0]))
    return {'excerpt': excerpt, 'start_char': start, 'end_char': start+len(excerpt),
            'score': score((start, excerpt))}

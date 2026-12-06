"""单实例内存限流；重启清空，不代替边缘代理防护。"""
from collections import deque
import threading
import time


class RateLimiter:
    def __init__(self, capacity=4096, clock=time.monotonic):
        self.capacity, self.clock = capacity, clock
        self.buckets = {}
        self.lock = threading.Lock()

    def allow(self, key, limit, seconds=60):
        current = self.clock()
        with self.lock:
            # 所有本项目限流窗口都是60秒；删除闲置桶，限制内存增长。
            for old in [k for k, v in self.buckets.items() if not v or v[-1] <= current-seconds]:
                del self.buckets[old]
            if key not in self.buckets:
                if len(self.buckets) >= self.capacity:
                    return False
                self.buckets[key] = deque()
            bucket = self.buckets[key]
            while bucket and bucket[0] <= current-seconds:
                bucket.popleft()
            if len(bucket) >= limit:
                return False
            bucket.append(current)
            return True

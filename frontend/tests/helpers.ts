// 测试用的 localStorage 内存实现：node 环境没有浏览器存储，
// 装上它之后可以验证「刷新后仍能查回」这类持久化行为。
class LocalStorageMock {
  private map = new Map<string, string>()

  getItem(key: string): string | null {
    return this.map.has(key) ? this.map.get(key)! : null
  }

  setItem(key: string, value: string): void {
    this.map.set(key, String(value))
  }

  removeItem(key: string): void {
    this.map.delete(key)
  }

  clear(): void {
    this.map.clear()
  }

  key(index: number): string | null {
    return [...this.map.keys()][index] ?? null
  }

  get length(): number {
    return this.map.size
  }
}

export const localStorageMock = new LocalStorageMock()

export function installLocalStorage(): void {
  Object.defineProperty(globalThis, 'window', {
    value: { localStorage: localStorageMock },
    configurable: true,
    writable: true,
  })
}

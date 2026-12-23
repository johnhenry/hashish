import { describe, expect, it } from 'vitest'
import { Hashish } from '../src/Hashish'
import { MemoryStorage } from '../src/storages/MemoryStorage'

const OPTIONS = { seed: 1, numberOfHashFunctions: 40, bucketSize: 4, shingleSize: 4 } as const

describe('re-adding an id', () => {
  it('replaces the previous document instead of duplicating the id', async () => {
    const hashish = new Hashish(OPTIONS)
    await hashish.addDocument('x', 'alpha beta gamma delta')
    await hashish.addDocument('x', 'zzzz yyyy xxxx wwww')

    expect(await hashish.documentIds()).toEqual(['x'])
    expect(await hashish.size()).toBe(1)
    expect((await hashish.exportIndex()).documents).toHaveLength(1)
    expect(await hashish.query({ text: 'alpha beta gamma delta' })).toEqual([])
    expect(await hashish.query({ text: 'zzzz yyyy xxxx wwww' })).toEqual([{ id: 'x' }])
  })

  it('leaves nothing behind after the re-added document is removed', async () => {
    const hashish = new Hashish(OPTIONS)
    await hashish.addDocument('x', 'alpha beta gamma delta')
    await hashish.addDocument('x', 'zzzz yyyy xxxx wwww')
    await hashish.removeDocument('x')

    expect(await hashish.size()).toBe(0)
    expect(await hashish.query({ text: 'alpha beta gamma delta' })).toEqual([])
    expect((hashish.storage as MemoryStorage).toJSON()).toEqual([])
  })

  it('keeps the previous document when the replacement is rejected', async () => {
    const hashish = new Hashish(OPTIONS)
    await hashish.addDocument('x', 'alpha beta gamma delta')
    await expect(hashish.addDocument('x', '')).rejects.toThrow()

    expect(await hashish.getDocument('x')).toBe('alpha beta gamma delta')
    expect(await hashish.size()).toBe(1)
  })

  it('MemoryStorage buckets hold each id once', async () => {
    const storage = new MemoryStorage()
    await storage.addToBucket('b', 1)
    await storage.addToBucket('b', 1)
    expect(await storage.getBucket('b')).toEqual([1])
  })
})

describe('ids with the same string form (1 and "1")', () => {
  it('are one document', async () => {
    const hashish = new Hashish(OPTIONS)
    await hashish.addDocument(1, 'alpha beta gamma delta')
    await hashish.addDocument('1', 'zzzz yyyy xxxx wwww')

    expect(await hashish.documentIds()).toEqual(['1'])
    expect(await hashish.getDocument(1)).toBe('zzzz yyyy xxxx wwww')
    expect(await hashish.query({ text: 'alpha beta gamma delta' })).toEqual([])
    expect(await hashish.query({ id: 1 })).toEqual([])

    await hashish.removeDocument(1)
    expect(await hashish.size()).toBe(0)
    expect((hashish.storage as MemoryStorage).toJSON()).toEqual([])
  })
})

describe('signature(text)', () => {
  it('returns the signature addDocument would store, without indexing', async () => {
    const hashish = new Hashish(OPTIONS)
    const signature = hashish.signature('alpha beta gamma delta')
    expect(await hashish.size()).toBe(0)

    await hashish.addDocument('x', 'alpha beta gamma delta')
    expect(signature).toEqual(await hashish.getSignature('x'))
  })

  it('rejects text that produces no shingles', () => {
    expect(() => new Hashish(OPTIONS).signature('')).toThrow()
    expect(() => new Hashish({ shingleUnit: 'word' }).signature('   ')).toThrow()
  })
})

describe('unseeded index', () => {
  const text = 'the quick brown fox jumps over the lazy dog'

  it('exports the generated seed, so an import reproduces the signatures', async () => {
    const original = new Hashish()
    await original.addDocument(1, text)
    const dump = await original.exportIndex()

    expect(dump.options.seed).toBe(original.seed)
    expect(Number.isInteger(dump.options.seed)).toBe(true)
    const restored = await Hashish.importIndex(dump)
    expect(await restored.getSignature(1)).toEqual(await original.getSignature(1))
  })

  it('can query a restored MemoryStorage dump by text using the exposed seed', async () => {
    const original = new Hashish()
    await original.addDocument(1, text)
    const storage = MemoryStorage.fromJSON((original.storage as MemoryStorage).toJSON())
    const restored = new Hashish({ seed: original.seed, storage })

    expect(await restored.query({ text })).toEqual([{ id: 1 }])
  })

  it('still draws a different seed per instance', () => {
    expect(new Hashish().seed).not.toBe(new Hashish().seed)
  })
})

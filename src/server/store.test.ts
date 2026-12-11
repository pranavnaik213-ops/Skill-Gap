import { describe, expect, it } from 'vitest';
import { MongoStore } from './store.js';

describe('MongoStore database configuration', () => {
  it('requires an explicit MongoDB URI instead of falling back to localhost', () => {
    const originalUri = process.env.MONGODB_URI;
    delete process.env.MONGODB_URI;
    try {
      expect(() => new MongoStore())
        .toThrow('MONGODB_URI must be configured; refusing to connect to a local default database.');
    } finally {
      if (originalUri === undefined) {
        delete process.env.MONGODB_URI;
      } else {
        process.env.MONGODB_URI = originalUri;
      }
    }
  });

  it('only accepts the existing skillpath database', () => {
    expect(() => new MongoStore('mongodb://localhost:27017/', 'another-database'))
      .toThrow('SkillPath must use the existing "skillpath" MongoDB database.');
  });
});

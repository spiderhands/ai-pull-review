import { BitbucketDiffProvider } from './bitbucket';
import { Config } from '../types';
import { describe, it, expect, jest, beforeEach } from '@jest/globals';

// Mock fetch globally
const mockFetch = jest.fn();
global.fetch = mockFetch;

describe('BitbucketDiffProvider', () => {
  const config: Config = {
    anthropicApiKey: 'test-key',
    model: 'test-model',
    include: ['*.txt', '*.md'],
    exclude: [],
    maxFiles: 100,
    maxSize: 1000,
    commentThreshold: 0.5,
    writePullRequest: false,
    output: 'stdout',
    dryRun: false,
    workingDir: '/test',
    mode: 'bitbucket',
    beforeLines: 3,
    afterLines: 3,
    bitbucket: {
      token: 'test-token',
      repo: 'test-workspace/test-repo',
      prId: 123,
    },
  };

  let provider: BitbucketDiffProvider;

  beforeEach(async () => {
    // Reset all mocks
    jest.clearAllMocks();

    // Mock PR details response
    mockFetch.mockImplementation((url: string) => {
      if (url.includes('/pullrequests/123')) {
        return Promise.resolve({
          ok: true,
          json: () =>
            Promise.resolve({
              id: 123,
              title: 'Test PR',
              source: {
                branch: { name: 'feature-branch' },
                commit: { hash: 'head-sha' },
              },
              destination: {
                branch: { name: 'main' },
                commit: { hash: 'base-sha' },
              },
            }),
        });
      }
      return Promise.resolve({
        ok: false,
        status: 404,
        text: () => Promise.resolve('Not found'),
      });
    });

    provider = await BitbucketDiffProvider.getInstance(config);
  });

  describe('getInstance', () => {
    it('should create provider with correct PR details', async () => {
      expect(provider).toBeInstanceOf(BitbucketDiffProvider);
      expect(mockFetch).toHaveBeenCalledWith(
        'https://api.bitbucket.org/2.0/repositories/test-workspace/test-repo/pullrequests/123',
        expect.objectContaining({
          headers: expect.objectContaining({
            Authorization: 'Bearer test-token',
          }),
        }),
      );
    });

    it('should throw error for invalid config', async () => {
      const invalidConfig = { ...config, bitbucket: undefined };
      await expect(BitbucketDiffProvider.getInstance(invalidConfig as any)).rejects.toThrow(
        'Bitbucket config is required',
      );
    });

    it('should handle API errors when getting PR details', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 404,
        text: () => Promise.resolve('Not found'),
      });

      await expect(BitbucketDiffProvider.getInstance(config)).rejects.toThrow(
        'Failed to get PR details: 404 Not found',
      );
    });
  });

  describe('getDiff', () => {
    it('should get diff with files', async () => {
      // Mock diffstat response
      mockFetch.mockImplementation((url: string) => {
        if (url.includes('/diffstat')) {
          return Promise.resolve({
            ok: true,
            json: () =>
              Promise.resolve([
                {
                  status: 'modified',
                  new: { path: 'test.txt' },
                  lines_added: 5,
                  lines_removed: 2,
                },
              ]),
          });
        }
        if (url.includes('/diff?path=test.txt')) {
          return Promise.resolve({
            ok: true,
            text: () => Promise.resolve('@@ -1,2 +1,5 @@\n-old\n+new\n+lines'),
          });
        }
        return Promise.resolve({ ok: false, status: 404 });
      });

      const diff = await provider.getDiff();
      expect(diff.baseSha).toBe('base-sha');
      expect(diff.headSha).toBe('head-sha');
      expect(diff.files).toHaveLength(1);
      expect(diff.files[0].filename).toBe('test.txt');
      expect(diff.files[0].status).toBe('modified');
      expect(diff.files[0].patch).toContain('@@ -1,2 +1,5 @@');
    });

    it('should handle API errors gracefully', async () => {
      mockFetch.mockImplementation(() =>
        Promise.resolve({
          ok: false,
          status: 500,
          text: () => Promise.resolve('Internal server error'),
        }),
      );

      await expect(provider.getDiff()).rejects.toThrow('Bitbucket API error 500');
    });
  });

  describe('getFileContent', () => {
    it('should get content of existing file', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        text: () => Promise.resolve('file content'),
      });

      const content = await provider.getFileContent('test.txt');
      expect(content).toBe('file content');
      expect(mockFetch).toHaveBeenCalledWith(
        'https://api.bitbucket.org/2.0/repositories/test-workspace/test-repo/src/head-sha/test.txt',
        expect.objectContaining({
          headers: expect.objectContaining({
            Authorization: 'Bearer test-token',
          }),
        }),
      );
    });

    it('should return empty string for non-existent file', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 404,
      });

      const content = await provider.getFileContent('nonexistent.txt');
      expect(content).toBe('');
    });

    it('should handle API errors gracefully', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 500,
      });

      const content = await provider.getFileContent('test.txt');
      expect(content).toBe('');
    });
  });

  describe('writeComment', () => {
    it('should post comment to PR', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({}),
      });

      await provider.writeComment('Test comment');

      expect(mockFetch).toHaveBeenCalledWith(
        'https://api.bitbucket.org/2.0/repositories/test-workspace/test-repo/pullrequests/123/comments',
        expect.objectContaining({
          method: 'POST',
          headers: expect.objectContaining({
            Authorization: 'Bearer test-token',
            'Content-Type': 'application/json',
          }),
          body: JSON.stringify({
            content: {
              raw: 'Test comment',
            },
          }),
        }),
      );
    });

    it('should handle API errors', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 400,
        text: () => Promise.resolve('Bad request'),
      });

      await expect(provider.writeComment('Test comment')).rejects.toThrow('Bitbucket API error 400');
    });
  });

  describe('getCommitMessages', () => {
    it('should get commit messages for PR', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve([
            {
              hash: 'abc123',
              message: 'Fix bug',
              author: {
                user: {
                  display_name: 'John Doe',
                },
              },
              date: '2023-01-01T00:00:00Z',
            },
          ]),
      });

      const commits = await provider.getCommitMessages('base-sha', 'head-sha');
      expect(commits).toHaveLength(1);
      expect(commits[0].sha).toBe('abc123');
      expect(commits[0].message).toBe('Fix bug');
      expect(commits[0].author).toBe('John Doe');
    });

    it('should handle API errors gracefully', async () => {
      mockFetch.mockResolvedValueOnce({
        ok: false,
        status: 500,
        text: () => Promise.resolve('Server error'),
      });

      const commits = await provider.getCommitMessages('base-sha', 'head-sha');
      expect(commits).toHaveLength(0);
    });
  });

  describe('listFiles', () => {
    it('should return empty array due to API limitations', async () => {
      const files = await provider.listFiles('', '*.txt');
      expect(files).toHaveLength(0);
    });
  });
});

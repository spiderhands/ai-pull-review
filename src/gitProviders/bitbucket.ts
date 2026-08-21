import assert from 'assert';
import { GitProvider, DiffSet, DiffSetEntry } from '../gitProvider';
import { Config, DIFF_STATUS, BitbucketConfig, CommitMessage } from '../types';
import { logger } from '../utils/logger';
import { filterPathsWithGlobAndPrefix, globToRegex, stripPrefix } from '../utils/glob';

interface PRDetails {
  headSha: string;
  baseSha: string;
}

interface BitbucketPR {
  id: number;
  title: string;
  source: {
    branch: { name: string };
    commit: { hash: string };
  };
  destination: {
    branch: { name: string };
    commit: { hash: string };
  };
}

interface BitbucketDiffStat {
  status: string;
  old?: { path: string };
  new?: { path: string };
  lines_added?: number;
  lines_removed?: number;
}

interface BitbucketCommit {
  hash: string;
  message: string;
  author: {
    user: {
      display_name: string;
    };
  };
  date: string;
}

function convertBitbucketStatus(status: string): DIFF_STATUS {
  switch (status) {
    case 'added':
      return 'added';
    case 'removed':
      return 'removed';
    case 'modified':
    case 'renamed':
    default:
      return 'modified';
  }
}

export class BitbucketDiffProvider implements GitProvider {
  private apiBaseUrl = 'https://api.bitbucket.org/2.0';

  constructor(
    private config: Config,
    private bitbucketConfig: BitbucketConfig,
    private prDetails: PRDetails,
  ) {}

  private async makeRequest(endpoint: string, options: RequestInit = {}): Promise<any> {
    const url = `${this.apiBaseUrl}${endpoint}`;
    const headers = {
      Authorization: `Bearer ${this.bitbucketConfig.token}`,
      'Content-Type': 'application/json',
      ...options.headers,
    };

    logger.debug('Making Bitbucket API request:', url);

    const response = await fetch(url, { ...options, headers });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Bitbucket API error ${response.status}: ${errorText}`);
    }

    return response.json();
  }

  static async getInstance(config: Config): Promise<BitbucketDiffProvider> {
    logger.debug('Initializing Bitbucket provider');
    assert(config.bitbucket, 'Bitbucket config is required');

    const { repo, prId, token } = config.bitbucket;

    // Get PR details
    const prUrl = `/repositories/${repo}/pullrequests/${prId}`;
    const response = await fetch(`${'https://api.bitbucket.org/2.0'}${prUrl}`, {
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Failed to get PR details: ${response.status} ${errorText}`);
    }

    const pr: BitbucketPR = await response.json();
    logger.debug('Got PR details', {
      headSha: pr.source.commit.hash,
      baseSha: pr.destination.commit.hash,
      title: pr.title,
    });

    return new BitbucketDiffProvider(config, config.bitbucket, {
      headSha: pr.source.commit.hash,
      baseSha: pr.destination.commit.hash,
    });
  }

  async getDiff(): Promise<DiffSet> {
    const { repo, prId } = this.bitbucketConfig;

    try {
      // Get diff stats to get list of changed files
      const diffStatsUrl = `/repositories/${repo}/pullrequests/${prId}/diffstat`;
      const diffStatsResponse = await this.makeRequest(diffStatsUrl);

      // Handle case where API returns an object with values array
      let diffStats: BitbucketDiffStat[] = [];
      if (Array.isArray(diffStatsResponse)) {
        diffStats = diffStatsResponse;
      } else if (diffStatsResponse && typeof diffStatsResponse === 'object' && 'values' in diffStatsResponse) {
        diffStats = (diffStatsResponse as any).values || [];
      } else {
        logger.warn('Unexpected diff stats response format:', diffStatsResponse);
        diffStats = [];
      }

      logger.debug('Got diff stats:', diffStats.length);

      // Convert to our format
      const diffFiles: DiffSetEntry[] = [];

      for (const stat of diffStats) {
        const filename = stat.new?.path || stat.old?.path || '';
        if (!filename) continue;

        // Get the actual diff for this file
        try {
          const fileDiffUrl = `/repositories/${repo}/pullrequests/${prId}/diff?path=${encodeURIComponent(filename)}`;
          const diffResponse = await fetch(`${this.apiBaseUrl}${fileDiffUrl}`, {
            headers: {
              Authorization: `Bearer ${this.bitbucketConfig.token}`,
              'Content-Type': 'application/json',
            },
          });

          if (diffResponse.ok) {
            const diffText = await diffResponse.text();
            diffFiles.push({
              filename,
              status: convertBitbucketStatus(stat.status),
              patch: diffText,
            });
          } else {
            logger.warn(`Could not get diff for file ${filename}: ${diffResponse.status}`);
            // Add file with empty patch if we can't get the diff
            diffFiles.push({
              filename,
              status: convertBitbucketStatus(stat.status),
              patch: '',
            });
          }
        } catch (error) {
          logger.error(`Error getting diff for ${filename}:`, error);
          // Add file with empty patch if we can't get the diff
          diffFiles.push({
            filename,
            status: convertBitbucketStatus(stat.status),
            patch: '',
          });
        }
      }

      return {
        files: diffFiles,
        baseSha: this.prDetails.baseSha,
        headSha: this.prDetails.headSha,
      };
    } catch (error) {
      logger.error('Error getting Bitbucket diff:', error);
      throw error;
    }
  }

  async writeComment(comment: string): Promise<void> {
    const { repo, prId } = this.bitbucketConfig;

    try {
      const commentUrl = `/repositories/${repo}/pullrequests/${prId}/comments`;

      await this.makeRequest(commentUrl, {
        method: 'POST',
        body: JSON.stringify({
          content: {
            raw: comment,
          },
        }),
      });

      logger.info('Comment written to Bitbucket PR');
    } catch (error) {
      logger.error('Error writing comment to Bitbucket PR:', error);
      throw error;
    }
  }

  async getFileContent(filename: string): Promise<string> {
    const { repo } = this.bitbucketConfig;

    try {
      const fileUrl = `/repositories/${repo}/src/${this.prDetails.headSha}/${filename}`;
      const response = await fetch(`${this.apiBaseUrl}${fileUrl}`, {
        headers: {
          Authorization: `Bearer ${this.bitbucketConfig.token}`,
        },
      });

      if (!response.ok) {
        if (response.status === 404) {
          logger.warn(`File not found: ${filename}`);
          return '';
        }
        throw new Error(`Failed to get file content: ${response.status}`);
      }

      const content = await response.text();
      logger.debug('Got file content', { filename, size: content.length });
      return content;
    } catch (error) {
      logger.error(`Error getting file content for ${filename}:`, error);
      return '';
    }
  }

  async listFiles(pathPrefix: string, glob: string): Promise<string[]> {
    const { repo } = this.bitbucketConfig;

    try {
      // Get all files in the repository at the head commit
      const treeUrl = `/repositories/${repo}/src/${this.prDetails.headSha}/`;
      const response = await fetch(`${this.apiBaseUrl}${treeUrl}`, {
        headers: {
          Authorization: `Bearer ${this.bitbucketConfig.token}`,
        },
      });

      if (!response.ok) {
        logger.error(`Failed to list files: ${response.status}`);
        return [];
      }

      // Bitbucket returns HTML for directory listings, not JSON
      // This is a limitation - we'll need to use a different approach
      // For now, return empty array and log the limitation
      logger.warn('Bitbucket provider: listFiles not fully implemented due to API limitations');
      return [];
    } catch (error) {
      logger.error(`Error listing files in ${pathPrefix} matching ${glob}:`, error);
      return [];
    }
  }

  async getCommitMessages(baseSha: string, headSha: string): Promise<CommitMessage[]> {
    const { repo, prId } = this.bitbucketConfig;

    try {
      logger.debug('Getting commit messages for Bitbucket PR', { repo, prId });

      // Get commits for the PR
      const commitsUrl = `/repositories/${repo}/pullrequests/${prId}/commits`;
      const commitsResponse = await this.makeRequest(commitsUrl);

      // Handle case where API returns an object with values array
      let commits: BitbucketCommit[] = [];
      if (Array.isArray(commitsResponse)) {
        commits = commitsResponse;
      } else if (commitsResponse && typeof commitsResponse === 'object' && 'values' in commitsResponse) {
        commits = (commitsResponse as any).values || [];
      } else {
        logger.warn('Unexpected commits response format:', commitsResponse);
        commits = [];
      }

      const commitMessages: CommitMessage[] = commits.map((commit) => ({
        sha: commit.hash,
        author: commit.author?.user?.display_name || 'Unknown',
        date: commit.date,
        message: commit.message,
      }));

      logger.debug('Found commit messages:', commitMessages.length);
      return commitMessages;
    } catch (error) {
      logger.error('Error getting commit messages from Bitbucket:', error);
      return [];
    }
  }
}

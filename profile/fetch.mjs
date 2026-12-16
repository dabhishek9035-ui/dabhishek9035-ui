import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CONFIG_PATH = path.join(__dirname, "config.json");
const OUT_PATH = path.join(__dirname, "data", "github.json");

const QUERY = `
query ProfileData($login: String!) {
  user(login: $login) {
    login
    name
    followers {
      totalCount
    }
    contributionsCollection {
      totalCommitContributions
      restrictedContributionsCount
      totalPullRequestContributions
      totalIssueContributions
      contributionCalendar {
        totalContributions
        weeks {
          contributionDays {
            date
            contributionCount
            contributionLevel
          }
        }
      }
    }
    pullRequests {
      totalCount
    }
    issues {
      totalCount
    }
    repositories(
      first: 100
      ownerAffiliations: OWNER
      privacy: PUBLIC
      orderBy: { field: UPDATED_AT, direction: DESC }
    ) {
      totalCount
      nodes {
        name
        isFork
        stargazerCount
        languages(first: 12, orderBy: { field: SIZE, direction: DESC }) {
          edges {
            size
            node {
              name
            }
          }
        }
      }
    }
  }
}
`;

const LEVEL_MAP = {
  NONE: 0,
  FIRST_QUARTILE: 1,
  SECOND_QUARTILE: 2,
  THIRD_QUARTILE: 3,
  FOURTH_QUARTILE: 4
};

async function main() {
  const token = process.env.GITHUB_TOKEN?.trim();
  if (!token) {
    console.log("[profile/fetch] No GITHUB_TOKEN found in environment — skipping live GraphQL fetch (render.mjs will use sample data until fetched).");
    process.exit(0);
  }

  const config = JSON.parse((await fs.readFile(CONFIG_PATH, "utf8")).replace(/^\uFEFF/, ""));
  const login = config.username;

  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      "User-Agent": `${login}-profile-cards`
    },
    body: JSON.stringify({
      query: QUERY,
      variables: { login }
    })
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`GitHub GraphQL HTTP ${res.status}: ${body}`);
  }

  const payload = await res.json();
  if (payload.errors?.length) {
    throw new Error(`GitHub GraphQL error: ${JSON.stringify(payload.errors)}`);
  }

  const user = payload.data?.user;
  if (!user) {
    throw new Error(`GitHub user '${login}' not found.`);
  }

  const cc = user.contributionsCollection;
  const cal = cc.contributionCalendar;
  const weeks = cal.weeks.map((w) =>
    w.contributionDays.map((d) => ({
      date: d.date,
      count: d.contributionCount,
      level: LEVEL_MAP[d.contributionLevel] ?? 0
    }))
  );

  const repos = user.repositories.nodes || [];
  let stars = 0;
  const languageSizes = {};

  for (const repo of repos) {
    stars += repo.stargazerCount || 0;
    if (repo.isFork || repo.name.toLowerCase() === login.toLowerCase()) {
      continue;
    }
    for (const edge of repo.languages?.edges || []) {
      const langName = edge.node?.name;
      if (langName && edge.size > 0) {
        languageSizes[langName] = (languageSizes[langName] || 0) + edge.size;
      }
    }
  }

  const commits =
    (cc.totalCommitContributions || 0) + (cc.restrictedContributionsCount || 0);
  const pullRequests = Math.max(
    user.pullRequests?.totalCount || 0,
    cc.totalPullRequestContributions || 0
  );
  const issues = Math.max(
    user.issues?.totalCount || 0,
    cc.totalIssueContributions || 0
  );

  const data = {
    fetchedAt: new Date().toISOString(),
    username: user.login,
    followers: user.followers?.totalCount || 0,
    repos: user.repositories?.totalCount || repos.length,
    stars,
    commits,
    pullRequests,
    issues,
    totalContributions: cal.totalContributions || 0,
    weeks,
    languages: languageSizes
  };

  await fs.mkdir(path.dirname(OUT_PATH), { recursive: true });
  await fs.writeFile(OUT_PATH, JSON.stringify(data, null, 2) + "\n", "utf8");
  console.log(
    `[profile/fetch] Saved live GitHub data for @${login} to profile/data/github.json (${data.totalContributions} contributions, ${data.repos} repos, ${data.stars} stars).`
  );
}

main().catch((err) => {
  console.error("[profile/fetch] Error:", err.message);
  process.exit(1);
});

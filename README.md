# pi config

A collection of pi packages. It contains 9 skill packages, 4 extension packages, and one all-in-one package.

## Install for usage

You have three options.

### Install everything together

Install the root package from the git repository:

```bash
pi install git:github.com/leo-kildani/pi_config
```

The root `package.json` loads every skill and every extension.

### Install one package alone

Each directory under `skills/` and `extensions/` is its own pi package with its own `package.json`. Install one package from a checkout of this repository:

```bash
pi install ./skills/ask
pi install ./skills/eli5
pi install ./skills/handoff
pi install ./skills/test-driven-development
pi install ./skills/tutor
pi install ./skills/using-git-worktrees
pi install ./skills/verification-before-completion
pi install ./skills/writing-for-agents
pi install ./skills/writing-in-ste
pi install ./extensions/plan
pi install ./extensions/subagent
pi install ./extensions/todowrite
pi install ./extensions/webtools
```

Each package is also ready for npm publish under its own name (`leok-pi-skill-<name>` or `leok-pi-<name>`).

### Try a package without installing it

```bash
pi -e ./extensions/plan
```

The webtools extension needs API keys. Copy `extensions/webtools/env.json.example` to `extensions/webtools/env.json`. Set the `exa` and `parallel` keys in that file. You can also set `EXA_API_KEY` and `PARALLEL_API_KEY` in the process environment.

## Install the external packages

The file `packages.txt` lists the external pi packages. Install each entry:

```bash
while read -r pkg; do pi install "$pkg"; done < packages.txt
```

## Pi version

The packages are verified with Pi 1.10.0. The minimum host version is 1.9.0, because `extensions/subagent` imports `formatReadLineRange` from `@earendil-works/pi-coding-agent`. The Pi 1.10.0 change to codemode `reachesTools` does not apply here, because every extension in this repository registers its tools at load.

## Docker harness

The Docker image runs as the unprivileged `node` user with UID and GID 1000. The user's home directory is `/home/node`. Pi stores its agent configuration, sessions, and state in `/home/node/.pi/agent`.

The Docker script mounts the named volume `pi-global-config-data` at `/home/node/.pi/agent`. This volume preserves agent configuration, sessions, and state between container runs.

From the repository root, enter the `docker/` directory and run the Docker script:

```bash
cd docker
./run-pi-harness-docker.sh
```

Apple container users must use `./run-pi-harness-apple-container.sh` instead.

The Docker script removes any existing container named `pi-coding-agent-container` with `docker rm -f`. This removes running, stopped, and paused containers. The script then starts a fresh container with `--rm`. Docker removes that container when it exits.

Without arguments, the Docker script mounts no project directories. The container has an empty `/workspace` directory. Pass one or more project directories to mount each project at `/workspace/<dir-name>`:

```bash
./run-pi-harness-docker.sh ~/path/to/projectA ~/path/to/projectB
```

The script mounts these directories as `/workspace/projectA` and `/workspace/projectB`.

### Hide sensitive project files

Place a `.guard` file in the root of each project that needs file masking. Add one `find -name` pattern per line. The patterns use standard basename matching, and match files by name anywhere in the project tree. For example, `.env` matches a root or nested `.env` file.

```text
.env
.env.*
*.pem
*.key
*.secrets
credentials.json
```

The Docker script finds matching files and bind-mounts `/dev/null` over each file in read-only mode (`:ro`). Reads return 0 bytes. Writes fail with `Read-only file system`. The script also masks `.guard` itself, so the agent cannot inspect the blocklist.

## Develop

Clone the repository for development:

```bash
git clone git@github-personal:leo-kildani/pi_config.git
cd pi_config
pnpm install
```

Run the tools:

```bash
pnpm typecheck   # tsc -p tsconfig.json
pnpm test        # node --experimental-strip-types --test "extensions/*/*.test.ts"
```

Each extension is a directory in `extensions/`. Each directory has an `index.ts` entry point. The root `package.json` lists each entry point in `pi.extensions`.

Add a runtime dependency to the root `dependencies` in `package.json`. Then run `pnpm install`.

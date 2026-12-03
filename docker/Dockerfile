FROM node:24-bookworm-slim

RUN corepack enable

# Install baseline dependencies
RUN apt-get update \
  && apt-get install -y --no-install-recommends \
     bash ca-certificates git ripgrep vim fd-find curl mold build-essential \
  && rm -rf /var/lib/apt/lists/*

# Micromamba: one static binary, no base environment
ARG MAMBA_VERSION=2.10.0-0
ENV MAMBA_ROOT_PREFIX=/opt/mamba
RUN ARCH="$(uname -m)" \
  && case "${ARCH}" in x86_64) MAMBA_ARCH=64 ;; aarch64) MAMBA_ARCH=aarch64 ;; *) echo "unsupported arch: ${ARCH}" >&2; exit 1 ;; esac \
  && curl -fsSL "https://github.com/mamba-org/micromamba-releases/releases/download/${MAMBA_VERSION}/micromamba-linux-${MAMBA_ARCH}" \
     -o /usr/local/bin/micromamba \
  && chmod +x /usr/local/bin/micromamba \
  && micromamba --version

# Own the directories while they are still empty, so no chown -R copies later
RUN mkdir -p "${MAMBA_ROOT_PREFIX}" /workspace \
  && chown node:node "${MAMBA_ROOT_PREFIX}" /workspace /usr/local/lib/node_modules /usr/local/bin

USER node
WORKDIR /workspace

# Install Pi globally
RUN npm install -g --ignore-scripts @earendil-works/pi-coding-agent

# Fresh 'pi' env baked into the image; cache dropped in the same layer
RUN micromamba create -y -n pi python=3.12 \
  && micromamba clean --all --yes \
  && rm -rf "${MAMBA_ROOT_PREFIX}/pkgs"

# Start every shell in the 'pi' env
RUN micromamba shell init --shell bash --root-prefix "${MAMBA_ROOT_PREFIX}" \
  && echo 'micromamba activate pi' >> /home/node/.bashrc
ENV BASH_ENV=/home/node/.bashrc

CMD ["/bin/bash", "--login"]

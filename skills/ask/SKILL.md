---
name: ask
description: Answers an operator's question and proposes an approach without carrying it out. Use only when the operator explicitly invokes `/skill:ask` for a question or work proposal.
disable-model-invocation: true
---

# Ask

## Overview

Answer the operator's question. Propose the work you would do when useful. Do not carry out the proposed work.

## Procedure

1. Read the invocation and identify the question or requested proposal.
2. Answer directly when the question is clear and you can give a reliable answer. Do not ask for details that cannot change the answer.
3. If missing context can change the answer, use `ask_user_question` to ask the operator focused clarifying questions. Ask only what you need.
4. Wait for the operator's answers. Then give a complete response.
5. State assumptions or uncertainty when they affect the answer.

Do not edit files, run commands, or implement a proposal. Keep the response concise.

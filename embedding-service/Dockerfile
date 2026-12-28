FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN ONNXRUNTIME_NODE_INSTALL_CUDA=skip npm ci --no-audit --no-fund

FROM scratch AS weights
ADD --checksum=sha256:cb99455288675345e1a4f411438d5d0adbba5fbd3a67ea4fb03c015433b996c1 https://huggingface.co/Xenova/multilingual-e5-small/resolve/761b726dd34fb83930e26aab4e9ac3899aa1fa78/config.json /model/config.json
ADD --checksum=sha256:a1d6bc8734a6f635dc158508bef000f8e2e5a759c7d92f984b2c86e5ff53425b https://huggingface.co/Xenova/multilingual-e5-small/resolve/761b726dd34fb83930e26aab4e9ac3899aa1fa78/tokenizer_config.json /model/tokenizer_config.json
ADD --checksum=sha256:0b44a9d7b51c3c62626640cda0e2c2f70fdacdc25bbbd68038369d14ebdf4c39 https://huggingface.co/Xenova/multilingual-e5-small/resolve/761b726dd34fb83930e26aab4e9ac3899aa1fa78/tokenizer.json /model/tokenizer.json
ADD --checksum=sha256:f80102d3f2a1229f387d3c81909990d8945513e347b0eab049f7de3c6f98c193 https://huggingface.co/Xenova/multilingual-e5-small/resolve/761b726dd34fb83930e26aab4e9ac3899aa1fa78/onnx/model_quantized.onnx /model/onnx/model_quantized.onnx

FROM build AS compiled
COPY tsconfig.json ./
COPY src ./src
RUN npm run build && npm prune --omit=dev --no-audit --no-fund

FROM node:22-bookworm-slim
WORKDIR /app
COPY --from=compiled /app/package.json ./
COPY --from=compiled /app/node_modules ./node_modules
COPY --from=compiled /app/dist ./dist
COPY --from=weights --chown=node:node /model /model
ENV MODEL_DIR=/model PORT=10000 NODE_ENV=production MALLOC_ARENA_MAX=2 MALLOC_TRIM_THRESHOLD_=65536 MALLOC_MMAP_THRESHOLD_=131072
RUN node dist/src/build-index.js
ENV SAMPLE_INDEX=/app/vectors.json
USER node
EXPOSE 10000
CMD ["node","--max-old-space-size=192","--expose-gc","dist/src/server.js"]

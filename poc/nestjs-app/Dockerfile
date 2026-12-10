FROM node:24-alpine AS lib-build
WORKDIR /lib
COPY package.json package-lock.json tsconfig.json ./
COPY src ./src
RUN npm ci --no-audit --no-fund && npm run build && mkdir /pack && npm pack --pack-destination /pack

FROM node:24-alpine
WORKDIR /app
COPY --from=lib-build /pack /pack
COPY poc/nestjs-app/package.json poc/nestjs-app/nest-cli.json poc/nestjs-app/tsconfig.json poc/nestjs-app/tsconfig.build.json ./
COPY poc/nestjs-app/src ./src
RUN npm pkg set "dependencies.@gestionpratique/node-gp1-bus-publisher=file:$(ls /pack/*.tgz)" && \
    npm install --no-audit --no-fund && \
    npm run build
CMD ["npm", "run", "start:prod"]

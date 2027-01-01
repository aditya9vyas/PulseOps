FROM node:24-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev && mkdir /data && chown node /data
COPY public public
COPY *.js ./
RUN npm run build
USER node
ENV HOST=0.0.0.0 DB=/data/pulse.db
EXPOSE 3000
CMD ["npm","start"]

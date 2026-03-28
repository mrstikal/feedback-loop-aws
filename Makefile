.PHONY: install build lint test deploy destroy

install:
	npm install

build:
	npm run build

lint:
	npm run lint

test:
	npm run test

deploy:
	npm --workspace infra run deploy

destroy:
	npm --workspace infra run destroy
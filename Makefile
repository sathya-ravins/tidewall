SAFE := tools/safe-run.sh

.PHONY: setup lint test e2e check dev

setup:
	npm ci
	pre-commit install

lint:
	npm run lint && npm run typecheck

test:
	$(SAFE) npm test

e2e:
	$(SAFE) npm run test:e2e

check: lint test
	gitleaks detect --no-banner
	trivy fs --scanners vuln,misconfig,secret --severity HIGH,CRITICAL .

dev:
	npm run dev:web

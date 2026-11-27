---
name: "위키 문서 개선/추가 (Wiki Feature)"
about: "Forgejo 위키 페이지 추가, 수정 또는 문서 구조 개선을 요청합니다"
title: "[Wiki]: "
labels:
  - "documentation"
  - "wiki"
---

### 📄 대상 위키 페이지 (Target Page)
관련된 위키 페이지를 선택하거나 새로 추가할 페이지 이름을 적어주세요:
- [ ] `Home.md`
- [ ] `_Sidebar.md`
- [ ] `Features.md`
- [ ] `Architecture.md`
- [ ] `Deployment.md`
- [ ] `Development.md`
- [ ] `Database-and-Migrations.md`
- [ ] `API-and-Hooks.md`
- [ ] `Migration-and-Backup.md`
- [ ] `Keyboard-Shortcuts.md`
- [ ] 새 페이지 (New Page): `페이지명.md`

### 🏷️ 변경 유형 (Change Type)
- [ ] 새 문서/섹션 추가 (New Page / Section)
- [ ] 코드/릴리스 변경사항 반영 (Sync with Code / Release)
- [ ] 오타/링크/다이어그램 수정 (Fix Typo / Link / Diagram)
- [ ] 문서 구조 개선 (Restructure)

### 💡 제안 배경 및 상세 내용 (Motivation & Details)
어떤 내용을 위키에 추가하거나 수정해야 하는지 구체적으로 작성해 주세요.
- 관련 PR / Issue / Release 태그: (예: `#30`, `v3.7.0`)
- 참고할 소스 파일 경로: (예: `pb_hooks/...`, `public/js/...`)

### ✅ 완료 체크리스트 (Checklist)
- [ ] `wiki/` 폴더의 마크다운 문서 작성 및 링크 검증
- [ ] 새 페이지 추가 시 `wiki/_Sidebar.md` 및 `wiki/Home.md` 목차 업데이트
- [ ] 실제 코드(`pb_hooks`, `pb_migrations`, `public/js`, `package.json`)와 일치 여부 확인
- [ ] Forgejo 위키 저장소(`expense_tracker.wiki.git`)에 반영 완료

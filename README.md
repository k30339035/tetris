# Babylon.js Photorealistic Template

Babylon.js 기반의 사실주의(Photorealistic) 3D 게임 클라이언트 기본 템플릿입니다.  
확장성을 위해 엔진/씬/렌더링/물리/에셋 로딩을 모듈로 분리했습니다.
또한 `firelight` 같은 상위 셸에 붙일 수 있도록 mount/unmount 수명주기 API를 제공합니다.

## 1) 디렉토리 구조

```text
babylon/
├─ index.html
├─ package.json
├─ tsconfig.json
├─ vite.config.ts
├─ public/
│  └─ models/
│     └─ README.md
└─ src/
   ├─ main.ts
   ├─ app/
   │  └─ BabylonApp.ts
   ├─ style.css
   ├─ core/
   │  ├─ EngineManager.ts
   │  ├─ SceneManager.ts
   │  └─ PhysicsManager.ts
   ├─ rendering/
   │  └─ EnvironmentManager.ts
   ├─ assets/
   │  └─ AssetLoader.ts
   └─ scenes/
      └─ MainScene.ts
```

## 2) 설치 및 실행

```bash
npm install
npm run dev
```

## 3) 기본 렌더링/물리 세팅

- PBR 머티리얼 기반 테스트 오브젝트(금속/플라스틱)
- HDRI 환경광(IBL) + Directional Light
- 고품질 Soft Shadow(PCF)
- Default Rendering Pipeline(AA, Bloom, Image Processing)
- Havok Physics 초기화 및 동적/정적 바디 샘플

핵심 파일:
- `src/core/EngineManager.ts`
- `src/core/SceneManager.ts`
- `src/core/PhysicsManager.ts`
- `src/rendering/EnvironmentManager.ts`
- `src/assets/AssetLoader.ts`
- `src/scenes/MainScene.ts`

## 4) glb 로딩 샘플

현재 코드는 아래 로봇 파일을 직접 로드합니다.

- `mdl/ChronoDrift_Sentinel_Rigged.glb`

로딩 위치:
- `src/scenes/MainScene.ts`의 `loadRobotModel()`

구현 포인트:
- `new URL("../../mdl/ChronoDrift_Sentinel_Rigged.glb", import.meta.url)`로 번들러 경로 처리
- 로드 후 섀도우 캐스터 등록
- 첫 인상 강화를 위한 카메라 인트로 + 림 라이트 + 자동 턴테이블 + 첫 AnimationGroup 재생

## 5) 확장 가이드

- 씬 확장: `src/scenes/`에 씬 클래스를 추가하고 `SceneManager`에서 전환 로직 확장
- 에셋 파이프라인: `AssetLoader`에 캐싱/프리로드/LOD 로직 추가
- 렌더링 품질 확장: SSAO/DOF/Color Grading, Reflection Probe, Volumetric 효과 추가
- 물리 확장: 충돌 레이어, 캐릭터 컨트롤러, 제약 조건(Constraint) 추가

## 6) 상위 셸(firelight) 임베드 가이드

`babylon`은 단독 실행도 가능하고, 다른 프로젝트에 임베드도 가능합니다.

핵심 API:
- `src/app/BabylonApp.ts`
- `mountBabylonApp({ canvas, autoStart })`
- `BabylonApp.start() / stop() / unmount()`

브라우저 전역 훅:
- `window.BabylonTemplate.mount(canvas?)`

권장 패턴:
1. 메뉴 진입 시 `mountBabylonApp()` 호출
2. 메뉴 전환 시 `app.unmount()` 호출 (이벤트/렌더 루프/DOM 오버레이 정리)

## 7) 통합 안정성 개선(이번 반영)

- 엔진 수명주기 분리: `start/stop/dispose`
- 씬 수명주기 분리: `SceneManager.dispose()`
- 리깅/인트로 리소스 정리: `RigController.dispose()`, `IntroDirector` cleanup
- 경로 안정화: `AssetLoader` 기본 경로를 `import.meta.env.BASE_URL` 기반으로 변경
- 물리 초기화 최적화: Havok 로더 Promise 캐싱(재마운트 시 중복 로드 방지)

## 8) 리깅 제어 데모 (현재 구현됨)

로봇 로드 후 `RigController`가 자동으로 붙습니다.

- 파일: `src/scenes/RigController.ts`
- 연결: `src/scenes/MainScene.ts`

제공 기능:
- 애니메이션 그룹 블렌딩(크로스 페이드)
- Head Look(카메라 방향 추적)
- Upper-Body Aim(상체 회전 에임)
- Procedural Reach(오른팔 리치 포즈)
- Hit Reaction(피격 리코일)

조작키:
- `1`, `2`, `3`: 애니메이션 슬롯 전환(크로스페이드)
- `L`: Head Look 토글
- `A`: Upper Aim 토글
- `R`: Reach 토글
- `H`: Hit Reaction 트리거

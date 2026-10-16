-- 처음 설치 값의 샘플 기관명을 HANUI로 (기본 로고가 HANUI 로고라 기관명·대체텍스트·저작권을 맞춘다).
-- V1은 이미 적용된 DB와 체크섬이 어긋나지 않게 그대로 두고, 관리자가 아직 바꾸지 않은 처음 값만 고친다.
UPDATE site_settings
SET name = 'HANUI',
    address = '(00000) 가상시 예시로 123 HANUI',
    copyright = '© HANUI. All rights reserved.'
WHERE id = 1
  AND name = '한울진흥원(가상)'
  AND copyright = '© 한울진흥원(가상). All rights reserved.';

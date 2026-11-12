-- 相遇偏好：性别/年龄范围过滤列（specs/18-encounters.md ENC-05 范围选择）。
-- 范围是多选档位数组；空数组 = 不限。只新增默认值列，无破坏性变更。
ALTER TABLE "encounter_preferences"
  ADD COLUMN "gender_range" "Gender"[] NOT NULL DEFAULT ARRAY[]::"Gender"[],
  ADD COLUMN "age_band_range" "AgeBand"[] NOT NULL DEFAULT ARRAY[]::"AgeBand"[];
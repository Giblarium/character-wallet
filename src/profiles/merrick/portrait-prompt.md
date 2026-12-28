# Промт для портрета Меррика Скромного

Вертикальный портрет по пояс, формат 3:4 (под `portrait.webp`, около 768×1024), тёмная палитра Шэдоумура. Без текста, рамок и логотипов.

## Основной промт

> Portrait of Merrick Skromny, a kithkin from Shadowmoor in a dark fantasy D&D 2024 style. Short, stocky humanoid with sturdy legs, long dexterous arms, a broad earnest face, large expressive eyes, round ears, and a calm, reserved lawful-neutral expression. A craftsman and armorer in a worn leather apron over practical dark work clothes, holding a small smithing tool or resting a hand on a workbench. Dim forge light and cool blue-grey shadows, Shadowmoor atmosphere, muted steel, charcoal, deep teal and warm ember accents. Subtle barely visible pale-blue psionic wisp near one hand instead of a full glowing blade. Vertical waist-up composition, centered subject, painterly realistic character portrait, soft rim light, high detail on face and leather apron, no text.

## Негативный промт

> full body, landscape, multiple characters, bright cheerful lighting, cartoon, anime, oversaturated colors, huge glowing weapon, horns, elf ears, beard, modern clothes, text, watermark, logo, frame, extra fingers, deformed hands.

## Русское описание для локальной модели

> Меррик Скромный — свояк Шэдоумура: невысокий, крепкий, с длинными руками, широким лицом, большими выразительными глазами и круглыми ушами. Сдержанный законно-нейтральный взгляд мастерового-оружейника, кожаный фартук поверх тёмной практичной одежды, мастерская, приглушённый свет горна, холодные сине-серые тени Шэдоумура и тёплые отблески углей. Психический клинок не показывать или оставить едва заметный синеватый росчерк у руки. Портрет вертикальный, по пояс.

## Параметры

- Соотношение сторон: 3:4, вертикаль.
- Освещение: приглушённое, тёплый контровой свет горна + холодный заполняющий.
- Итоговый файл: `src/profiles/merrick/portrait.webp`; после замены заглушки пересобрать `dist/` командой `node tools/build.mjs`.

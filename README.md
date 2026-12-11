# HISTORIEI Studio

Estúdio simples para criar vídeos curtos com IA: rumores e cortes de futebol, fofocas, curiosidades e histórias, contados no tom de um amigo contando a novidade. Funciona só com serviços gratuitos, e fica melhor com a API paga do Claude.

**3 abas:**

1. **💬 Chat**: escolha o tipo (Automático, Cortes de futebol, Fofoca, Curiosidade, História) e diga o tema. A IA (Claude pago com pesquisa na web, ou Gemini grátis com pesquisa no Google) pesquisa o que está rolando, separa fato de rumor com as fontes, dá 3 ideias, faz perguntas e escreve o roteiro cena por cena, com o visual de cada cena (imagem de IA, lance, foto ou card), o texto da thumbnail, legenda e hashtags. "🆕 Novo assunto" começa outro tema na mesma conversa.
2. **🎬 Edição**: linha do tempo com prévia ao vivo. Gera imagens e voz por cena, importa fotos e vídeos, movimento de câmera (zoom, panorâmica, câmera na mão), transições, carimbo de data/local estilo máquina de escrever, legenda palavra por palavra (fonte, cores, contorno, posição), filtros de cor, granulado, vinheta, música com "abaixar na fala", formatos 9:16, 16:9 e 1:1. Exporta MP4 com FFmpeg (usa a placa NVIDIA quando existe) e áudio normalizado em −14 LUFS. Aba **⚽ Lances**: busca vídeos de melhores momentos no YouTube, baixa em 720p, acha os trechos bons (2 a 6 s) e coloca nas cenas (o Claude escolhe olhando os quadros), monta cards de manchete, números e frase, e gera a thumbnail em pé e deitada.
3. **🚀 Postar**: publica ou agenda pela **Zernio** no TikTok, Instagram, YouTube e outras redes.

Mais a aba **🔑 Chaves**, onde ficam as chaves (criptografadas pelo Windows, só no seu PC).

## Serviços gratuitos usados

| Função | Padrão | Alternativas |
|---|---|---|
| Chat e roteiro | Google Gemini (chave grátis) | Claude (pago, o melhor: pesquisa na web e escolha dos lances), Groq, IA extra |
| Métricas | YouTube Data API (grátis) | — |
| Imagens | Pollinations (sem chave) | Cloudflare Workers AI, Gemini imagem, fal.ai FLUX Pro (pago), importar as suas |
| Voz | Edge TTS (sem chave, ilimitado) | ElevenLabs (10 mil caracteres/mês grátis, só vozes padrão ou suas), VoiceStudio no PC (API igual à da ElevenLabs) |
| Lances | yt-dlp (busca e download, sem chave; o app baixa sozinho se faltar) + FFmpeg (trocas de câmera) | importar vídeos |
| Cards e thumbnail | HTML desenhado pelo próprio app | — |
| Transcrição | Groq Whisper (grátis) | — |
| Animação das cenas | LTX-Video 2B (distilled) no ComfyUI portátil, rodando na placa NVIDIA do PC (grátis, ilimitado; instala ~13,6 GB com o OK do usuário) | movimento de câmera no FFmpeg quando não der |
| Vídeo | FFmpeg (NVENC ou CPU) | importar vídeos prontos |
| Postagem | Zernio | — |

## Requisitos

- Windows 10/11 64 bits.
- FFmpeg no PATH: `winget install Gyan.FFmpeg` (depois reabra o app).
- Animação com IA: placa NVIDIA com 6 GB ou mais (testado para RTX 3060 Ti 8 GB) e ~22 GB livres. Fica em `%LOCALAPPDATA%\HISTORIEI Studio\ia-video`.

## Desenvolvimento

```bash
npm install
npm run dev        # abre o app
npm test           # testes (inclui um render real com FFmpeg)
npm run typecheck
npm run dist:win   # gera o instalador em release/
```

## Lançar uma versão (atualização automática)

Suba o campo `version` do `package.json` (ex.: 0.1.0 → 0.1.1) e envie para o `main`.
O GitHub Actions gera o `HISTORIEI-Studio-Setup.exe` e publica no Releases. Quem já tem o
app instalado recebe a atualização sozinho (aparece "Reiniciar e atualizar" no topo).

Link para compartilhar o instalador: https://github.com/JulianoBoaventura/historiei-studio/releases/latest

# Novidades

## 0.1.4
- Legenda: as palavras não saem mais grudadas na prévia ("Existeum som").
- Legenda com muito mais opções: 7 estilos prontos (Viral amarelo, Caixa na palavra, Documentário, Faixa preta, Impacto vermelho, Neon, Minimal), altura livre na tela, faixa atrás da frase ou caixa colorida na palavra falada, cor e opacidade do fundo, sombra, animação (pop ou pulo), zoom da palavra falada, espaço entre letras, revelar palavra por palavra e cor própria para palavras-chave. Mais fontes do Windows.
- Palavras-chave: escreva *palavra* na fala e ela aparece com a cor de destaque na legenda (o locutor não lê os asteriscos).
- Pausas dramáticas de verdade: [pausa], [pausa curta], [pausa longa] ou [pausa 1.5s] na fala viram silêncio real na narração. Botões para inserir na aba Cena.
- Trocas de cena fluidas: a voz perde o silêncio que vinha no começo e no fim de cada cena, e as cenas novas entram com "Dissolver" (transição cruzada curta). Novas transições: Escurecer, Deslizar e Zoom. Duração da transição e respiro entre falas ajustáveis na aba Visual, e botão "⚡ Deixar o vídeo fluido" para projetos antigos.

## 0.1.3
- Chat: quando o Gemini chega no limite grátis (erro 429), o app tenta o modelo Gemini "lite" e, se ainda assim não der, responde com o Groq automaticamente, com um aviso no topo da resposta. O contrário também vale.
- Nova "IA extra" na aba Chaves: qualquer serviço compatível com OpenAI, como o FreeLLMAPI rodando no seu PC (http://localhost:3001/v1, modelo "auto") ou o OpenRouter. Entra como mais uma reserva do chat ou como IA principal.

## 0.1.2
- "Gerar o que falta" parava depois de 3 cenas mesmo quando tudo dava certo (contava cada cena pronta como erro). Corrigido: agora vai até o fim.
- Chave do Pollinations sem saldo (pollen) ou recusada: o app volta sozinho para o modo grátis (1 imagem a cada 45 s) em vez de falhar.

## 0.1.1
- Groq: o modelo llama-3.3-70b-versatile foi desligado pelo Groq (16/08/2026). Agora o padrão é openai/gpt-oss-120b, quem tinha o modelo antigo salvo é trocado sozinho, e se o Groq desligar outro modelo o app escolhe um novo da lista do Groq.
- Botão Testar das chaves agora testa a chave certa (Gemini ou Groq).
- Imagens pelo Pollinations sem chave: o app respeita o limite grátis (1 imagem a cada 45 s), espera sozinho quando o Pollinations pede e não para mais com "3 erros seguidos". Com chave do Pollinations usa a API nova, sem fila. Se o Cloudflare estiver configurado, ele vira reserva quando o Pollinations estiver no limite.
- Transcrição: se o whisper-large-v3-turbo sair do ar, usa o whisper-large-v3.

## 0.1.0
- Primeira versão: Chat de tendências com métricas, Edição com prévia ao vivo e exportação MP4, Postar pela Zernio, Chaves.
- Atualização automática pelo GitHub Releases.

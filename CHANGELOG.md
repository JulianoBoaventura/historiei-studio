# Novidades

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

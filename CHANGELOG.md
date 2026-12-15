# Novidades

## 0.6.0
- Exportação: a fala não some mais nas partes com vídeo. O vídeo exportado tinha um buraco de uns 3 s no áudio dentro do primeiro vídeo inserido. Agora o áudio de cada cena sai com o tamanho exato e o tempo é refeito em todas as emendas, então não sobra buraco.
- Legenda: os pontos de interrogação (e ! , .) aparecem na prévia e no vídeo exportado. A voz devolvia as palavras sem pontuação; agora cada palavra pega a forma escrita no texto da cena. Vale também para projetos antigos, sem refazer a voz.
- Novo "✂️ Escolher o trecho do vídeo (quadro a quadro)" em qualquer cena com vídeo (lance baixado ou vídeo importado): tira de miniaturas do vídeo inteiro, tira quadro a quadro em volta da agulha, "📍 Começar aqui" e "🏁 Terminar aqui" (teclas I e O; setas ← → andam um quadro, Shift + seta um segundo). Se o trecho for mais curto que a fala, ele toca em câmera lenta (até 0,5×); se for mais longo, é cortado no fim da fala. Sem narração, a cena fica com o tempo exato do trecho.

## 0.5.1
- Lances: a prévia não fica mais preta e o "🔄 Trocar lance" troca de verdade. O player não conseguia pular para o meio do vídeo baixado; agora consegue.
- Novo "✂️ Editar lance": abre o vídeo baixado inteiro numa janela grande, com a faixa laranja do trecho que entra na cena. Dá para tocar, voltar e avançar (5 s, 1 s ou quadro a quadro), clicar nas trocas de câmera achadas, "📍 Começar o trecho aqui", "🏁 Terminar aqui" (muda a duração da cena), "👁 Ver só o trecho", escolher outro vídeo baixado, enquadramento e som original, e ir para a cena anterior ou a próxima sem fechar. Duplo clique na miniatura da cena também abre.
- Opção de esconder o carimbo de data/local ("10 DEZ 2026 · SÃO PAULO") em todas as cenas: aba Legenda ou no campo Carimbo da cena.
- A prévia do enquadramento "vídeo inteiro" mostra o fundo desfocado, igual ao vídeo final. A miniatura da cena mostra o começo do trecho.

## 0.5.0
- Chat para tudo: escolha o tipo do vídeo (Automático, ⚽ Cortes de futebol, 🗣️ Fofoca, 🤯 Curiosidade, 📜 História). O roteiro agora fala como um amigo contando a novidade (nada de narrador de documentário), separa o que é fato do que é rumor e diz quem deu a notícia.
- API do Claude (paga) no chat: pesquisa na web com as fontes no fim da resposta, ideias e roteiros melhores. Escolha o modelo na aba Chaves (Opus, Sonnet ou Haiku). Se o Claude ficar sem crédito ou fora do ar, o app responde com o Gemini/Groq e avisa.
- Botão "🆕 Novo assunto": começa outro tema na mesma conversa e a IA pesquisa de novo (antes ela continuava presa no assunto anterior). As métricas do YouTube usam o tema novo.
- Cortes de jogador (aba ⚽ Lances na Edição): busca vídeos de melhores momentos, baixa em 720p, acha os trechos bons (2 a 6 s, sem telas pretas) e coloca nas cenas. Com o Claude, ele olha os quadros e escolhe o melhor trecho para cada cena. "🔄 Trocar lance", ajuste de onde o trecho começa e enquadramento "vídeo inteiro com fundo desfocado".
- Cards: manchete (com a fonte e selo RUMOR/OFICIAL), números (estatísticas) e frase de impacto, com a foto do jogador desfocada no fundo.
- Thumbnail chamativa em pé (1080x1920) e deitada (1280x720), com texto grande, selo e cor de destaque.
- Cada cena tem um "Visual": imagem de IA, lance, foto ou card. Só as imagens de IA são animadas.
- ElevenLabs: o erro "not found" / "plano grátis" agora é explicado em português. Botão "Carregar minhas vozes" mostra só as vozes que sua conta pode usar (🔒 nas da biblioteca, que pedem plano pago) e "Testar a voz".
- Voz pelo VoiceStudio (no seu PC, grátis) e imagens pagas pela fal.ai (FLUX Pro) como opções.
- Novas entonações: "Amigo contando a fofoca", "Narrador de futebol empolgado" e "Fofoqueiro de bastidor". Duração "20 a 30 s".
- Correções: a edição não se perde mais ao trocar de projeto logo depois de mexer, e apagar um projeto não o recria.

## 0.4.0
- Animação com IA no seu PC, obrigatória em todo vídeo: cada cena vira um clipe animado de verdade (personagens e cenário se mexendo), feito pela placa de vídeo NVIDIA com o modelo aberto LTX-Video 2B. Grátis e sem limite.
- Instalação pelo app (aba Chaves ou botão "🎬 Instalar animação" na Edição): mostra a placa, o tamanho do download (~13,6 GB) e o espaço livre, e só começa depois do seu OK. O download continua de onde parou se a internet cair. Botão "Apagar do PC" libera o espaço.
- "Gerar o que falta" agora faz imagens, vozes e depois anima todas as cenas. O Exportar anima antes o que faltar. Se uma cena não animar, ela usa o movimento de câmera (o vídeo nunca trava).
- A IA do roteiro escreve "o que se mexe" em cada cena; dá para editar na aba Cena e usar "🎬 Animar de novo".
- Prévia e export usam o clipe animado com um movimento de câmera suave por cima; clipes mais curtos que a cena ficam em câmera lenta leve.

## 0.3.0
- 10 estilos de animação para as imagens (os mesmos do reel): Massinha, Anime, Pixel Art, Vetor plano, Quadrinhos, Animação 3D, Desenho animado, Low-poly retrô, Livro ilustrado e Blocos de brinquedo. Os estilos antigos (Documentário, Pintura, Sombrio, Futurista) continuam.
- Aba Visual da Edição com cartões de estilo: clique para usar, "👁 Prévia" gera a cena escolhida naquele estilo (mesma semente em todos, para comparar lado a lado) e "👁 Prévia dos 10" gera todos de uma vez.
- "🔁 Refazer imagens no estilo" troca as imagens de todas as cenas pelo estilo novo.
- O chat pergunta o estilo com os 10 novos e a IA só repete o personagem fixo nos prompts; o estilo escolhido nas perguntas não é mais trocado pelo da IA.

## 0.2.0
- Chat pergunta antes de montar: depois do tema, a IA mostra o que está em alta e 3 ideias e faz perguntas com botões (qual ideia, perguntas do próprio tema, entonação do locutor, voz, tipo de imagem, como as imagens se mexem, troca de cenas, estilo de legenda e duração). Tudo com opção "Outra…". As respostas já ajustam a voz, o estilo das imagens, a legenda e o ritmo na Edição.
- Roteiro de nível profissional: gancho nos 3 primeiros segundos, contexto com data e local, atos que sobem a tensão, virada, dado forte e final em loop, frases curtas para o ouvido, pausas dramáticas marcadas e palavras-chave. Botões: Gancho mais forte, Mais suspense, Encurtar 20%, Outra ideia.
- Prompts de imagem melhores: cena primeiro, enquadramento, luz e clima, personagem fixo repetido em todas as cenas, composição vertical e sem texto na imagem.
- Novo painel "📝 Roteiro" na Edição (aberto em tela larga): todas as cenas com a parte (GANCHO, ATO 1...), fala e prompt editáveis, contagem de palavras e tempo, "✨ Revisar tudo" com pedido livre, "✨ Reescrever" uma cena e "🎨 Melhorar" o prompt da imagem.
- Vozes novas (multilíngues do Edge, grátis): Andrew (masculina grave), Brian, Florian e Ava.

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

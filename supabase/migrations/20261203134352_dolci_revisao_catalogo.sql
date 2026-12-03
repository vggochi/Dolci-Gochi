-- Revisão editorial do cardápio. A descrição anterior protege edições posteriores.
update public.dolci_produtos p
set descricao = revisao.nova
from (values
  ('Bombom de Morango', 'Nosso bombom de morango tem a crocância da casquinha de chocolate, o frescor do morango e a cremosidade irresistível do brigadeiro de Ninho.', 'Morango fresco e brigadeiro de Ninho, envoltos em uma casquinha crocante de chocolate.'),
  ('Brownie de Brigadeiro de Cacau', 'Brownie recheado de brigadeiro de cacau: a combinação perfeita entre a intensidade do chocolate e a cremosidade do brigadeiro!', 'Brownie de chocolate com recheio cremoso de brigadeiro de cacau.'),
  ('Brownie de Maracujá', 'Brownie macio com um recheio cremoso de maracujá!', 'Brownie macio com recheio cremoso de maracujá e um toque azedinho.'),
  ('Brownie de Morango', 'Brownie recheado com brigadeiro de Nutella e coberto com brigadeiro de cacau.', 'Brownie de morango recheado com brigadeiro de Nutella e coberto com brigadeiro de cacau.'),
  ('Brownies', 'Cada pedaço é uma combinação perfeita de textura macia e sabor intenso de chocolate.', 'Brownies de chocolate com massa macia e sabor intenso.'),
  ('Brownietone', 'A união perfeita para os apaixonados por chocolate neste Natal. Nossa massa artesanal de brownie, densa, úmida e com a clássica casquinha crocante, moldada no tradicional formato natalino.', 'Brownie artesanal em formato de panetone, com massa úmida e casquinha crocante.'),
  ('Chocotone no Pote Dois Amores', 'Camadas irresistíveis de massa macia de chocotone intercaladas com o clássico brigadeiro gourmet e o cremoso brigadeiro de Leite Ninho.', 'Camadas de chocotone macio intercaladas com brigadeiro gourmet e brigadeiro de leite Ninho.'),
  ('Cookie de Kinder Bueno', 'Cookie recheado de Kinder Bueno: crocante e cremoso, com o sabor inconfundível em cada mordida.', 'Cookie crocante por fora, com recheio cremoso de Kinder Bueno.'),
  ('Cookie de Kit Kat', 'Cookie quentinho e macio, recheado com a crocância do Kit Kat.', 'Cookie macio com recheio de Kit Kat, que dá crocância a cada mordida.'),
  ('Cookie de Oreo com Nutella', 'Cookie crocante por fora, com recheio cremoso de Nutella e pedaços de Oreo.', 'Cookie crocante por fora, com recheio de Nutella e pedaços de Oreo.'),
  ('Cookies Clássicos', 'Crocantes por fora e macios por dentro, perfeitos para acompanhar seu café ou chá. O sabor que você ama, sem recheio!', 'Cookies sem recheio, crocantes por fora e macios por dentro. Vão bem com café ou chá.'),
  ('Cookies Natalinos', 'Massa amanteigada, macia por dentro e crocante nas bordas, carregada com pedaços de chocolate nobre e decorada com confeitos vermelhos e verdes. É a lembrança perfeita para adoçar o Natal.', 'Cookies de massa amanteigada, com bordas crocantes, pedaços de chocolate e confeitos vermelhos e verdes.'),
  ('Copo da Felicidade de Ninho com Morango', 'Creme de leite Ninho super cremoso, morangos fresquinhos e muito sabor em cada colherada!', 'Camadas de creme de leite Ninho com morangos frescos.'),
  ('Copo da Felicidade de Nutella', 'Brigadeiro de avelã cremoso, brownie super macio e chocolatudo, morangos fresquinhos e suculentos, muita Nutella.', 'Camadas de brigadeiro de avelã, brownie macio, morangos frescos e Nutella.'),
  ('Copo da Felicidade Trufado de Maracujá', 'Brigadeiro 50% cacau, brigadeiro de maracujá e camadas trufadas.', 'Camadas trufadas de brigadeiro com 50% de cacau e brigadeiro de maracujá.'),
  ('Copo da Felicidade: Brigadeiro, Ninho, Brownie e Morango', 'Brigadeiro cremoso, camadas suaves de Ninho, pedaços de brownie e morangos fresquinhos.', 'Camadas de brigadeiro cremoso, creme de Ninho, pedaços de brownie e morangos frescos.'),
  ('Coxinha de Morango com Brigadeiro', 'Nossa Coxinha de Morango é macia, saborosa e recheada com muito chocolate para adoçar o seu dia.', 'Morango envolto em brigadeiro de chocolate, em formato de coxinha.'),
  ('Coxinha de Morango Ferrero Rocher', 'Feita com brigadeiro especial e pedacinhos crocantes de avelã.', 'Coxinha de morango com brigadeiro e pedacinhos crocantes de avelã.'),
  ('Coxinhas de Brigadeiro e Ninho com Nutella', 'Apenas morangos selecionados, muito recheio e amor em formato de coxinha.', 'Coxinhas doces com morangos selecionados e recheios de brigadeiro e de Ninho com Nutella.'),
  ('Ferrero Rocher', 'Massa macia com gotas de chocolate, ricamente recheada com brigadeiro gourmet, a autêntica Nutella e amendoim triturado crocante.', 'Panetone com gotas de chocolate, recheado com brigadeiro gourmet, Nutella e amendoim crocante triturado.'),
  ('Guirlanda de Brownie', 'Massa de brownie artesanal macia e intensamente chocolatuda, decorada com autênticos brigadeiros gourmet e morangos frescos. É a sobremesa perfeita para brilhar no centro da sua mesa de Natal.', 'Guirlanda de brownie artesanal decorada com brigadeiros gourmet e morangos frescos.'),
  ('Kinder Bueno', 'Massa macia com gotas de chocolate, generosamente recheada com brigadeiro cremoso de Leite Ninho, creme de Kinder Bueno, autêntica Nutella e pedaços de Kinder Bueno. A finalização ganha destaque com barrinhas de Kinder no topo.', 'Panetone com gotas de chocolate, brigadeiro de leite Ninho, Nutella e creme e pedaços de Kinder Bueno. Barrinhas de Kinder decoram a cobertura.'),
  ('Ninho com Nutella', 'Massa macia com gotas de chocolate, generosamente recheada com brigadeiro gourmet 50% cacau e pedaços de morangos frescos. A finalização conta com cobertura de chocolate branco e brigadeiros artesanais.', 'Panetone com gotas de chocolate e recheio cremoso de Ninho e Nutella.'),
  ('Ninho com Oreo', 'Massa macia com gotas de chocolate, generosamente recheada com brigadeiro cremoso de Leite Ninho e pedaços crocantes de biscoito Oreo. Finalizado com Chocolate Branco, biscoitos Oreo e brigadeiro gourmet de Ninho.', 'Panetone com gotas de chocolate, brigadeiro de leite Ninho e pedaços de Oreo, decorado com chocolate branco, biscoitos Oreo e brigadeiro de Ninho.'),
  ('Panetone de Brigadeiro', 'Massa macia com gotas de chocolate intensamente recheada com brigadeiro gourmet 50% cacau. A finalização conta com cobertura de chocolate blend e quatro brigadeiros artesanais.', 'Panetone com gotas de chocolate, recheio de brigadeiro com 50% de cacau e cobertura de chocolate blend com quatro brigadeiros artesanais.'),
  ('Panetone de Morango', 'Massa macia com gotas de chocolate, generosamente recheada com brigadeiro gourmet 50% cacau e pedaços de morangos frescos. A finalização conta com cobertura de chocolate blend, brigadeiros artesanais.', 'Panetone com gotas de chocolate, recheio de brigadeiro com 50% de cacau e morangos frescos, coberto com chocolate blend e brigadeiros artesanais.'),
  ('Torta Cookie', 'Uma base crocante de cookie, recheada com muita Nutella cremosa, perfeita para qualquer momento.', 'Torta com base crocante de cookie e recheio cremoso de Nutella.')
) as revisao(nome, anterior, nova)
where p.nome = revisao.nome and p.descricao is not distinct from revisao.anterior;

with pesos as (
  select id, substring(peso_volume from '^[0-9]+')
    || case when peso_volume ~* 'ml$' then ' mL' else ' g' end as texto
  from public.dolci_produtos
  where peso_volume ~* '^[0-9]+[[:space:]]*(g|ml)$'
)
update public.dolci_produtos p
set peso_volume = pesos.texto
from pesos
where p.id = pesos.id and p.peso_volume is distinct from pesos.texto;

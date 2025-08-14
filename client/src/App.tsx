import { useState, useEffect, useRef, useCallback } from "react";

// Web Speech API polyfill
declare global {
  interface Window {
    SpeechRecognition: any;
    webkitSpeechRecognition: any;
    mozSpeechRecognition: any;
    msSpeechRecognition: any;
    oSpeechRecognition: any;
  }
}

// Web Speech API tipleri
interface SpeechRecognition extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: (event: SpeechRecognitionEvent) => void;
  onerror: (event: SpeechRecognitionErrorEvent) => void;
  onend: () => void;
}

interface SpeechRecognitionEvent {
  results: SpeechRecognitionResultList;
  resultIndex: number;
}

interface SpeechRecognitionResultList {
  readonly length: number;
  item(index: number): SpeechRecognitionResult;
  [index: number]: SpeechRecognitionResult;
}

interface SpeechRecognitionResult {
  readonly length: number;
  item(index: number): SpeechRecognitionAlternative;
  [index: number]: SpeechRecognitionAlternative;
  isFinal: boolean;
}

interface SpeechRecognitionAlternative {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionErrorEvent extends Event {
  error: string;
  message: string;
}

import { useTheme } from './contexts/ThemeContext';
import { useIsMobile } from './hooks/use-mobile';
import { useToast } from './contexts/ToastContext';
import { useNeuralNetwork } from './hooks/use-neural-network';
import { EnhancedMemorySystem } from './lib/EnhancedMemorySystem';
import { AdvancedAI } from './lib/AdvancedAI';
import { SemanticAnalyzer } from './lib/SemanticAnalyzer';
import { TrainingDataAnalyzer } from './lib/TrainingDataAnalyzer';
import { NetworkNode, addCellsToNetwork, removeCellsFromNetwork } from './lib/NeuralNetworkUtils';
import { v4 as uuidv4 } from 'uuid';

// Components
import Header from './components/Header';
import { Eye, Zap, Moon, Sun, Brain } from 'lucide-react';
import ChatPanel from './components/ChatPanel';
import NeuralNetworkPanel from './components/NeuralNetworkPanel';
import MemoryPanel from './components/MemoryPanel';
import CorrectAnswerModal from './components/CorrectAnswerModal';
import BatchTrainingModal from './components/BatchTrainingModal';
import CellDetailsModal from './components/CellDetailsModal';
import { TurkishDictionaryPanel } from './components/TurkishDictionaryPanel';
import { AIStatusPanel } from './components/AIStatusPanel';

// Types
interface Message {
  id: string;
  content: string;
  isUser: boolean;
  timestamp: number;
  error?: boolean;
  thinking?: boolean;
  feedback?: number;
  attachments?: string[];
  module?: 'info' | 'humor' | 'advice' | 'feedback' | 'learning_request' | 'default'; // Modül tipi
  isSpoken?: boolean; // Sesli yanıt verildi mi
}

// Basit eğitim verisi yapısı
interface TrainingPair {
  userInput: string;
  systemOutput: string;
  confidence?: number;
  category?: string;
  contextualInfo?: {
    entities?: string[];
    keywords?: string[];
  };
  timestamp?: number;
}

export default function App(): JSX.Element {
  // Theme hooks - güvenli kullanım
  const isMobile = useIsMobile();

  // Theme context'i güvenli şekilde kullan
  let isDarkMode = false;
  try {
    const themeContext = useTheme();
    isDarkMode = themeContext.isDarkMode;
  } catch (error) {
    console.error('Tema context hatası:', error);
    // Fallback: localStorage'dan direkt oku
    if (typeof window !== 'undefined' && window.localStorage) {
      const saved = localStorage.getItem('theme');
      isDarkMode = saved === 'dark';
    }
  }
  const { addToast } = useToast();

  // State for messages
  const [messages, setMessages] = useState<Message[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [currentMessageId, setCurrentMessageId] = useState<string | null>(null); // Bu artık kullanılmıyor ancak kaldırılmadı
  const [originalQuestion, setOriginalQuestion] = useState<string>("");
  const [currentIncorrectAnswer, setCurrentIncorrectAnswer] = useState<string>(""); // Bu artık kullanılmıyor ancak kaldırılmadı
  const [trainHistory, setTrainHistory] = useState<TrainingPair[]>([]); // Eğitim geçmişi

  // Gelişmiş AI ve Bellek Sistemleri
  const [advancedAI] = useState(() => new AdvancedAI());
  const [memorySystem] = useState(() => new EnhancedMemorySystem());
  const [semanticAnalyzer] = useState(() => new SemanticAnalyzer(null, memorySystem)); // TurkishDictionary burada henüz hazır değil
  const [trainingAnalyzer] = useState(() => new TrainingDataAnalyzer(null, memorySystem)); // TurkishDictionary burada henüz hazır değil
  const [showAIStatus, setShowAIStatus] = useState(false);
  const [isLoading, setIsLoading] = useState(false); // Mesaj gönderilirken yüklenme durumu

  // State for current question being trained
  const [currentQuestion, setCurrentQuestion] = useState('');

  // Bellek sistemini useRef ile sarma
  const memorySystemRef = useRef(memorySystem);

  // Basit varlık çıkarımı
  const extractSimpleEntities = (text: string): string[] => {
    const words = text.split(/\s+/);
    const entities: string[] = [];

    words.forEach(word => {
      const cleanWord = word.toLowerCase().replace(/[^\wçğıöşü]/g, '');
      if (cleanWord.length > 3) {
        // Bu kısımda TurkishDictionary henüz yüklenmemiş olabileceğinden dikkatli olunmalı
        // Şimdilik basit kelime kontrolü yapılabilir veya bu fonksiyona dictionary parametresi eklenebilir
        // Eğer dictionary zaten varsa bu kısım çalışır
        if (semanticAnalyzer.turkishDictionary && semanticAnalyzer.turkishDictionary.getWord) {
          const entry = semanticAnalyzer.turkishDictionary.getWord(cleanWord);
          if (entry && ['isim', 'fiil'].includes(entry.type)) {
            entities.push(cleanWord);
          }
        } else {
          // Dictionary yoksa, sadece kelimenin kendisini ekle (daha az doğru olur)
          entities.push(cleanWord);
        }
      }
    });

    return entities;
  };

  // Girdiyi kategorize et
  const categorizeInput = (input: string): string => {
    const text = input.toLowerCase();

    if (text.includes('merhaba') || text.includes('selam')) return 'greeting';
    if (text.includes('adın') || text.includes('kim')) return 'personal';
    if (text.includes('nasıl') || text.includes('iyi') || text.includes('kötü')) return 'emotion';
    if (text.includes('nedir') || text.includes('ne demek')) return 'information';
    if (text.includes('yap') || text.includes('git') || text.includes('gel')) return 'action';
    if (text.includes('nerede') || text.includes('yer')) return 'location';

    return 'general';
  };

  // Basit semantik benzerlik hesaplama
  const calculateSemanticSimilarity = (text1: string, text2: string): number => {
    const words1 = text1.toLowerCase().split(/\s+/).filter(w => w.length > 2);
    const words2 = text2.toLowerCase().split(/\s+/).filter(w => w.length > 2);

    if (words1.length === 0 || words2.length === 0) return 0;

    const commonWords = words1.filter(w => words2.includes(w));
    const totalWords = new Set([...words1, ...words2]).size;

    return commonWords.length / totalWords;
  };

  // Ağ durumu alma fonksiyonu
  const getNetworkState = useCallback(() => {
    // Bu fonksiyonun ağ durumunu döndürmesi bekleniyor, ancak mevcut kodda tanımlı değil.
    // Gerekirse useNeuralNetwork hook'undan ilgili bilgileri çekmek için güncellenmelidir.
    console.warn("getNetworkState fonksiyonu tanımlanmamış veya kullanılmıyor.");
    return { nodeCount: 0, relationCount: 0 }; // Varsayılan değerler
  }, []);

  // Bilinçlenme sistemini başlat
  useEffect(() => {
    try {
      // Başlangıçta bilinçlenme durumunu kontrol et
      const consciousness = memorySystemRef.current.getConsciousnessState();

      // Eğer bilinçlenme bellekleri yoksa, ilk bilinçlenme belleğini oluştur
      if (!consciousness.domains || consciousness.domains.length === 0) {
        memorySystemRef.current.createConsciousnessMemory("Sistem başlatıldı. İlk bilinçlenme adımı.");
        console.log("🧠 Gelişmiş AI ve Bilinçlenme sistemi başlatıldı");
      }

      // AI sistemini başlat
      console.log("🚀 Gelişmiş AI sistemi aktif edildi - Özerk öğrenme başladı");

      // AI sistem durumunu raporla
      const initialAIStatus = advancedAI.getAIStatus();
      console.log("⚡ Süper Akıllı AI Durumu:", {
        learningRate: `${initialAIStatus.metrics.learningRate}x Kuantum Hızı`,
        adaptationSpeed: `${initialAIStatus.metrics.adaptationSpeed}x Uyum`,
        patternRecognition: `${initialAIStatus.metrics.patternRecognition}x Desen Tanıma`,
        creativityIndex: `${initialAIStatus.metrics.creativityIndex}x Yaratıcılık`,
        problemSolvingAbility: `${initialAIStatus.metrics.problemSolvingAbility}x Problem Çözme`,
        overallIntelligence: `%${initialAIStatus.overallIntelligence.toFixed(1)} Zeka Seviyesi`,
        status: "🎯 Sürekli kendini geliştiren, hızlı öğrenen AI sistemi hazır!"
      });
    } catch (error) {
      console.error("Bilinçlenme sistemi başlatma hatası:", error);
    }
  }, []);

  // Yardımcı fonksiyon: Benzerlik skoru hesaplama
  function calculateSimilarityScore(str1: string, str2: string): number {
    // Eğer metinlerden biri diğerinin içindeyse yüksek benzerlik
    if (str1.toLowerCase().includes(str2.toLowerCase()) ||
        str2.toLowerCase().includes(str1.toLowerCase())) {
      return 0.9;
    }

    // Kelime bazlı basit benzerlik hesabı
    const words1 = str1.toLowerCase().split(/\s+/).filter(w => w.length > 3);
    const words2 = str2.toLowerCase().split(/\s+/).filter(w => w.length > 3);

    let commonWords = 0;
    for (const word of words1) {
      if (words2.includes(word)) commonWords++;
    }

    // Benzerlik oranı - ortak kelime sayısı / toplam benzersiz kelime sayısı
    const uniqueWords = new Set([...words1, ...words2]);
    return uniqueWords.size > 0 ? commonWords / uniqueWords.size : 0;
  }

  // Gelişmiş temizlik fonksiyonu
  function cleanResponse(response: string): string {
    if (!response) return response;

    // Bilinçlenme mesajı tekrarlarını temizle
    const bilinclenmeParts = response.split('Bilinçlenme: Sistem başlatıldı. İlk bilinçlenme adımı.');
    if (bilinclenmeParts.length > 2) {
      // Sadece bir kere tutmak için
      response = bilinclenmeParts[0] + 'Bilinçlenme: Sistem başlatıldı. İlk bilinçlenme adımı.' + bilinclenmeParts.slice(2).join('');
    }

    // Diğer tekrarları temizle
    response = response
      .replace(/Bu konuyla ilgili bildiğim[:]*\s*/g, '')
      .replace(/Bu konuda bildiğim[:]*\s*/g, '')
      .replace(/^"(.+)"$/g, '$1')
      .replace(/\s+/g, ' ')
      .trim();

    return response;
  }

  // Kişisel bilgi çıkarma fonksiyonu
  function extractPersonalInfo(text: string): string | null {
    const lowerText = text.toLowerCase();

    // İsim çıkarma
    const namePatterns = [
      /(?:benim\s+)?adım\s+(\w+)/i,
      /(?:ben\s+)?(\w+)(?:\s+diye\s+geçerim|\s+adında\s+biriyim)/i,
      /bana\s+(\w+)\s+(?:de|diye)\s+(?:çağır|söyle)/i,
      /ismim\s+(\w+)/i
    ];

    for (const pattern of namePatterns) {
      const match = text.match(pattern);
      if (match && match[1] && match[1].length > 1) {
        return `Kullanıcının adı: ${match[1]}`;
      }
    }

    // Yaş bilgisi
    const agePatterns = [
      /(?:ben\s+)?(\d{1,2})\s+yaşındayım/i,
      /yaşım\s+(\d{1,2})/i,
      /(\d{1,2})\s+yaşında\s+(?:bir\s+)?(?:kişi|insan)yim/i
    ];

    for (const pattern of agePatterns) {
      const match = text.match(pattern);
      if (match && match[1]) {
        const age = parseInt(match[1]);
        if (age >= 5 && age <= 120) {
          return `Kullanıcının yaşı: ${age}`;
        }
      }
    }

    // Meslek bilgisi
    const jobPatterns = [
      /(?:ben\s+)?(\w+(?:\s+\w+)?)\s+(?:olarak\s+)?çalışıyorum/i,
      /mesleğim\s+(\w+(?:\s+\w+)?)/i,
      /(?:ben\s+)?bir\s+(\w+(?:\s+\w+)?)yim/i,
      /işim\s+(\w+(?:\s+\w+)?)/i
    ];

    for (const pattern of jobPatterns) {
      const match = text.match(pattern);
      if (match && match[1] && match[1].length > 2) {
        return `Kullanıcının mesleği: ${match[1]}`;
      }
    }

    // Şehir/konum bilgisi
    const locationPatterns = [
      /(\w+(?:\s+\w+)?)\s*(?:'de|'da|'te|'ta)\s+(?:yaşıyorum|oturuyorum)/i,
      /(?:ben\s+)?(\w+(?:\s+\w+)?)(?:lı|li|lu|lü)yim/i,
      /(?:şu\s+an\s+)?(\w+(?:\s+\w+)?)\s*(?:'de|'da|'te|'ta)yım/i
    ];

    for (const pattern of locationPatterns) {
      const match = text.match(pattern);
      if (match && match[1] && match[1].length > 2) {
        return `Kullanıcının konumu: ${match[1]}`;
      }
    }

    // Hobiler ve ilgi alanları
    const hobbyPatterns = [
      /(\w+(?:\s+\w+)?)\s+(?:yapmayı\s+)?(?:seviyorum|sevdiğim)/i,
      /hobim\s+(\w+(?:\s+\w+)?)/i,
      /boş\s+zamanlarımda\s+(\w+(?:\s+\w+)?)\s+(?:yaparım|yapmayı\s+severim)/i,
      /ilgi\s+alanım\s+(\w+(?:\s+\w+)?)/i
    ];

    for (const pattern of hobbyPatterns) {
      const match = text.match(pattern);
      if (match && match[1] && match[1].length > 2) {
        return `Kullanıcının hobisi: ${match[1]}`;
      }
    }

    return null;
  }

  // Kullanıcının kişisel bilgilerini alma
  function getUserPersonalInfo(): Record<string, string> {
    const personalMemories = memorySystemRef.current.longTerm.filter(
      memory => memory.type === 'long-term' && memory.content.includes('Kullanıcının')
    );

    const personalInfo: Record<string, string> = {};

    personalMemories.forEach(memory => {
      if (memory.content.includes('Kullanıcının adı:')) {
        const name = memory.content.split('Kullanıcının adı:')[1]?.trim();
        if (name) personalInfo.name = name;
      }
      if (memory.content.includes('Kullanıcının yaşı:')) {
        const age = memory.content.split('Kullanıcının yaşı:')[1]?.trim();
        if (age) personalInfo.age = age;
      }
      if (memory.content.includes('Kullanıcının mesleği:')) {
        const job = memory.content.split('Kullanıcının mesleği:')[1]?.trim();
        if (job) personalInfo.job = job;
      }
      if (memory.content.includes('Kullanıcının konumu:')) {
        const location = memory.content.split('Kullanıcının konumu:')[1]?.trim();
        if (location) personalInfo.location = location;
      }
      if (memory.content.includes('Kullanıcının hobisi:')) {
        const hobby = memory.content.split('Kullanıcının hobisi:')[1]?.trim();
        if (hobby) personalInfo.hobby = hobby;
      }
    });

    return personalInfo;
  }

  // Kişisel dokunuş ekleme
  function addPersonalTouch(userMessage: string, botResponse: string, personalInfo: Record<string, string>): string {
    const lowerMessage = userMessage.toLowerCase();

    // İsim hatırlatması
    if (personalInfo.name && (lowerMessage.includes('adım') || lowerMessage.includes('ismim'))) {
      return `Tabii ki hatırlıyorum ${personalInfo.name}! ${botResponse}`;
    }

    // Yaş ile ilgili hatırlatma
    if (personalInfo.age && lowerMessage.includes('yaş')) {
      return `Sen ${personalInfo.age} yaşındasın, değil mi ${personalInfo.name || ''}? ${botResponse}`;
    }

    // Meslek ile ilgili hatırlatma
    if (personalInfo.job && (lowerMessage.includes('iş') || lowerMessage.includes('meslek') || lowerMessage.includes('çalış'))) {
      return `${personalInfo.job} olarak çalıştığını biliyorum. ${botResponse}`;
    }

    // Konum ile ilgili hatırlatma
    if (personalInfo.location && (lowerMessage.includes('nerede') || lowerMessage.includes('şehir') || lowerMessage.includes('konum'))) {
      return `${personalInfo.location}'de yaşıyorsun, değil mi? ${botResponse}`;
    }

    // Hobi ile ilgili hatırlatma
    if (personalInfo.hobby && (lowerMessage.includes('hobi') || lowerMessage.includes('sever') || lowerMessage.includes('boş zaman'))) {
      return `${personalInfo.hobby} yapmayı sevdiğini hatırlıyorum! ${botResponse}`;
    }

    // Genel selamlaşmalarda kişisel bilgi kullanma
    if ((lowerMessage.includes('merhaba') || lowerMessage.includes('selam')) && personalInfo.name) {
      if (Math.random() < 0.3) { // %30 ihtimalle kişisel bilgi kullan
        return `Merhaba ${personalInfo.name}! ${botResponse.replace(/Merhaba!?\s*/i, '')}`;
      }
    }

    // Nasılsın sorularında kişiselleştirme
    if (lowerMessage.includes('nasılsın') && (personalInfo.name || personalInfo.job)) {
      const personal = personalInfo.name ? ` ${personalInfo.name}` : '';
      const jobContext = personalInfo.job ? ` ${personalInfo.job} işlerin nasıl gidiyor?` : '';
      return `İyiyim${personal}!${jobContext} ${botResponse}`;
    }

    return botResponse;
  }

  // Aynı soru tekrar sorulduğunda alternatif yanıt üretme
  function generateAlternativeResponse(question: string): string {
    const alternatives = [
      "Bu soruyu daha önce cevaplamıştım. ",
      "Daha önce bu konuyu açıklamıştım. ",
      "Bu konuda daha önce bilgi vermiştim. ",
      "Aynı soruyu tekrar soruyorsunuz. ",
      "Bu konuyu daha önce konuşmuştuk. "
    ];

    // Son mesajlarda aynı soruya verilen cevapları bul
    const userQuestionIndex = messages.findIndex(
      msg => msg.isUser && msg.content.toLowerCase().trim() === question.toLowerCase().trim()
    );

    if (userQuestionIndex !== -1 && userQuestionIndex + 1 < messages.length) {
      let previousResponse = messages[userQuestionIndex + 1].content;

      // Yanıtı temizle
      previousResponse = cleanResponse(previousResponse);

      // Eğer temizlenen yanıt çok kısa veya boşsa, sadece basit yanıt ver
      if (previousResponse.length < 10) {
        return "Bu konuda daha önce konuşmuştuk. Başka bir konuda size yardımcı olabilir miyim? 🤔";
      }

      // Rastgele alternatif giriş seç
      const randomIntro = alternatives[Math.floor(Math.random() * alternatives.length)];

      // Basit emoji ekle
      const simpleEmojis = ['💭', '🔄', '📝'];
      const randomEmoji = simpleEmojis[Math.floor(Math.random() * simpleEmojis.length)];

      return randomIntro + previousResponse + " " + randomEmoji;
    }

    // Daha önce bir cevap bulunamadıysa varsayılan yanıt
    return "Size nasıl yardımcı olabilirim? 😊";
  }

  // Neural network hook
  const {
    userNetworks,
    systemNetworks,
    relations,
    bidirectionalRelations,
    activatedNodes,
    trainNetwork,
    batchTrainNetworkItems,
    refreshNetwork,
    getNetworkStats,
    processUserInput,
    trainHistory: networkTrainHistory, // useNeuralNetwork'dan gelen trainHistory
    networkState // networkState'i de alalım
  } = useNeuralNetwork();

  // Gelişmiş eğitim verileri analizi için trainHistory'yi kullan
  // Eğer useNeuralNetwork'dan gelen trainHistory varsa, onu kullan
  // Aksi halde kendi trainHistory state'ini kullan
  const currentTrainHistory = networkTrainHistory && networkTrainHistory.length > 0 ? networkTrainHistory : trainHistory;

  // Eğitim verilerini periyodik olarak analiz et
  const analyzeTrainingData = useCallback(() => {
    // Minimum 5 veri olmalı ve trainingAnalyzer ile dictionary yüklenmiş olmalı
    if (currentTrainHistory.length >= 5 && trainingAnalyzer && trainingAnalyzer.turkishDictionary) {
      const analysisResult = trainingAnalyzer.analyzeTrainingData(currentTrainHistory);

      console.log('📊 Eğitim Veri Analizi Tamamlandı:', {
        totalPairs: analysisResult.insights.totalPairs,
        patterns: analysisResult.insights.patternCount,
        relations: analysisResult.insights.relationCount,
        clusters: analysisResult.insights.clusterCount,
        avgConfidence: analysisResult.insights.averageConfidence.toFixed(3),
        topCategories: analysisResult.insights.topCategories
      });

      // Keşfedilen kalıpları bellek sistemine ekle
      analysisResult.discoveredPatterns.forEach(pattern => {
        if (pattern.frequency >= 3) {
          memorySystemRef.current.addMemory(
            `Keşfedilen kalıp: "${pattern.pattern}" (${pattern.frequency} kez görüldü)`,
            'anlamlandirma',
            [],
            `Kalıp analizi: ${pattern.contextualRules.join(', ')}`
          );
        }
      });

      // Güçlü ilişkileri hafızaya al
      analysisResult.contextualRelations
        .filter(rel => rel.strength > 0.8)
        .forEach(relation => {
          memorySystemRef.current.addMemory(
            `Güçlü ilişki: ${relation.relationType} bağlantısı (güç: ${relation.strength.toFixed(2)})`,
            'anlamlandirma',
            [],
            `Bağlam: ${relation.context.join(', ')}`
          );
        });
    } else if (currentTrainHistory.length < 5) {
      // console.log(`Eğitim verisi analizi için yeterli veri yok: ${currentTrainHistory.length}/5`);
    }
  }, [currentTrainHistory, trainingAnalyzer, memorySystemRef]);

  // Analizi periyodik olarak çalıştır
  useEffect(() => {
    const interval = setInterval(() => {
      if (currentTrainHistory.length > 0) {
        analyzeTrainingData();
      }
    }, 30000); // 30 saniyede bir analiz

    return () => clearInterval(interval);
  }, [analyzeTrainingData]);

  // Gelişmiş yanıt üretme fonksiyonu
  const generateResponse = async (input: string, recentConversation: string = ""): Promise<{ response: string; usedTraining: TrainingPair | null; confidence: number; notification?: string }> => {
    const cleanInput = input.toLowerCase().trim();

    // ÖNCELİKLE: Tam eşleşme kontrolü - hem networkTrainHistory hem de trainHistory'de ara
    let exactMatch = null;

    // Önce networkTrainHistory'den ara (useNeuralNetwork hook'undan gelen)
    if (networkTrainHistory && networkTrainHistory.length > 0) {
      exactMatch = networkTrainHistory.find(pair =>
        pair.userInput.toLowerCase().trim() === cleanInput
      );
    }

    // Bulunamadıysa trainHistory'den ara (local state)
    if (!exactMatch) {
      exactMatch = currentTrainHistory.find(pair =>
        pair.userInput.toLowerCase().trim() === cleanInput
      );
    }

    if (exactMatch) {
      console.log(`✅ Tam eşleşme bulundu: "${input}" -> "${exactMatch.systemOutput}"`);
      return {
        response: exactMatch.systemOutput,
        usedTraining: exactMatch,
        confidence: 1.0,
        notification: '🎯 Öğretilen cevap kullanıldı'
      };
    }

    // İKİNCİL: Benzer eşleşme kontrolü (büyük-küçük harf, boşluk farklılıkları)
    let similarMatch = null;

    // Önce networkTrainHistory'den ara
    if (networkTrainHistory && networkTrainHistory.length > 0) {
      similarMatch = networkTrainHistory.find(pair => {
        const pairInput = pair.userInput.toLowerCase().trim();
        const inputWords = cleanInput.split(/\s+/).sort();
        const pairWords = pairInput.split(/\s+/).sort();

        // Kelime dizileri aynı mı?
        if (inputWords.length === pairWords.length) {
          const wordMatch = inputWords.every((word, index) =>
            word === pairWords[index] ||
            calculateWordSimilarity(word, pairWords[index]) > 0.8
          );
          if (wordMatch) return true;
        }

        // Kelime sırası farklı olabilir mi?
        if (inputWords.length === pairWords.length && inputWords.length <= 5) {
          const allWordsMatch = inputWords.every(word =>
            pairWords.some(pWord => word === pWord || calculateWordSimilarity(word, pWord) > 0.8)
          );
          return allWordsMatch;
        }

        return false;
      });
    }

    // Bulunamadıysa trainHistory'den ara
    if (!similarMatch) {
      similarMatch = currentTrainHistory.find(pair => {
        const pairInput = pair.userInput.toLowerCase().trim();
        const inputWords = cleanInput.split(/\s+/).sort();
        const pairWords = pairInput.split(/\s+/).sort();

        // Kelime dizileri aynı mı?
        if (inputWords.length === pairWords.length) {
          const wordMatch = inputWords.every((word, index) =>
            word === pairWords[index] ||
            calculateWordSimilarity(word, pairWords[index]) > 0.8
          );
          if (wordMatch) return true;
        }

        // Kelime sırası farklı olabilir mi?
        if (inputWords.length === pairWords.length && inputWords.length <= 5) {
          const allWordsMatch = inputWords.every(word =>
            pairWords.some(pWord => word === pWord || calculateWordSimilarity(word, pWord) > 0.8)
          );
          return allWordsMatch;
        }

        return false;
      });
    }

    if (similarMatch) {
      console.log(`✅ Benzer eşleşme bulundu: "${input}" -> "${similarMatch.systemOutput}"`);
      return {
        response: similarMatch.systemOutput,
        usedTraining: similarMatch,
        confidence: 0.95,
        notification: '📚 Analiz ile eşleşme bulundu'
      };
    }

    // ÜÇÜNCÜL: Gelişmiş analiz
    let bestMatch: TrainingPair | null = null;
    let matchScore = 0;
    let responseModule: Message['module'] = 'info'; // Varsayılan modül

    // Tüm eğitim verilerini birleştir (hem networkTrainHistory hem de trainHistory)
    const allTrainingData = [
      ...(networkTrainHistory || []),
      ...currentTrainHistory
    ].filter((pair, index, arr) =>
      // Tekrarları engelle - aynı userInput'a sahip olanları filtrele
      arr.findIndex(p => p.userInput.toLowerCase().trim() === pair.userInput.toLowerCase().trim()) === index
    );

    // Eğitim verilerini analiz et
    if (allTrainingData.length > 0 && trainingAnalyzer && trainingAnalyzer.turkishDictionary) {
      const analysisResult = trainingAnalyzer.analyzeTrainingData(allTrainingData);

      // Analizlenmiş verilerden en iyi eşleşmeyi bul
      for (const pair of analysisResult.analyzedPairs) {
        let score = 0;

        // Tam eşleşme kontrolü (zaten yukarıda yapıldı, ancak güvenlik için)
        if (pair.userInput.toLowerCase().trim() === cleanInput) {
          bestMatch = pair;
          matchScore = 1.0;
          break;
        }

        // Semantik benzerlik
        const semanticSimilarity = calculateSemanticSimilarity(input, pair.userInput);
        score += semanticSimilarity * 0.4;

        // Bağlamsal benzerlik - ortak varlıklar
        const inputEntities = extractSimpleEntities(input);
        const pairEntities = pair.contextualInfo?.entities || [];
        const commonEntities = inputEntities.filter(e => pairEntities.includes(e));
        if (inputEntities.length > 0) {
          score += (commonEntities.length / inputEntities.length) * 0.3;
        }

        // Kategori uyumluluğu
        const inputCategory = categorizeInput(input);
        if (pair.category === inputCategory && inputCategory !== 'general') {
          score += 0.2;
        }

        // Güven skoru bonusu
        score += (pair.confidence || 0.5) * 0.1;

        if (score > matchScore && score > 0.3) {
          bestMatch = pair;
          matchScore = score;
        }
      }

      // Eğer iyi bir eşleşme bulunursa
      if (bestMatch && matchScore > 0.6) {
        return {
          response: bestMatch.systemOutput,
          usedTraining: bestMatch,
          confidence: matchScore,
          notification: '📚 Analiz ile eşleşme bulundu'
        };
      }
    }

    // Eğer hiçbir eşleşme bulunamazsa, AI'dan yanıt al
    let aiResponse = '';
    let confidence = 0.2; // Varsayılan düşük güven

    try {
      const aiResult = await processUserInput(input);
      aiResponse = aiResult.response;
      confidence = aiResult.confidence || 0.2;

      // Eğer özel modal tetikleyici gelirse, modal aç
      if (aiResponse === 'MODAL_TRIGGER_UNKNOWN') {
        console.log('🚨 Modal tetikleyici algılandı, modal açılıyor');

        // Bilinmeyen soru için kullanıcıdan cevap iste
        const unknownQuestionId = `unknown_${Date.now()}`;
        localStorage.setItem('pending_question', JSON.stringify({
          id: unknownQuestionId,
          question: input,
          timestamp: Date.now()
        }));

        // Bellek sistemine bilinmeyen soru kaydı
        memorySystemRef.current.addMemory(
          `Bilinmeyen soru: "${input.trim()}" - Kullanıcıdan cevap bekleniyor`,
          'anlamlandirma',
          [],
          'high'
        );

        // Modal durumunu ayarla
        setCurrentQuestion(input);
        setShowCorrectAnswer(true);
        return { response: '', usedTraining: null, confidence: 0.1 };
      }

      // Yanıtı temizle
      aiResponse = cleanResponse(aiResponse);

      console.log('✅ Neural network\'den geçerli cevap alındı:', aiResponse.substring(0, 50) + '...');
      
      // Geçerli cevap varsa direkt döndür - modal açma
      return {
        response: aiResponse,
        usedTraining: null,
        confidence: confidence,
        notification: undefined
      };

      // Basit kural tabanlı modül tespiti
      const lowerResponse = aiResponse.toLowerCase();
      if (
        lowerResponse.includes('güldür') ||
        lowerResponse.includes('komik') ||
        lowerResponse.includes('espri') ||
        lowerResponse.includes('şaka') ||
        lowerResponse.includes('😂') ||
        lowerResponse.includes('😄') ||
        lowerResponse.includes('🤣')
      ) {
        responseModule = 'humor';
      } else if (
        lowerResponse.includes('öner') ||
        lowerResponse.includes('tavsiye') ||
        lowerResponse.startsWith('yapmanızı tavsiye ederim') ||
        lowerResponse.includes('yapabilirsiniz') ||
        lowerResponse.includes('deneyebilirsiniz') ||
        lowerResponse.includes('denemenizi öneririm')
      ) {
        responseModule = 'advice';
      } else if (
        lowerResponse.includes('düşünüyor musunuz') ||
        lowerResponse.includes('nasıl buldunuz') ||
        lowerResponse.includes('yardımcı oldu mu') ||
        lowerResponse.includes('bilgi almak ister misiniz') ||
        lowerResponse.includes('ne düşünüyorsunuz') ||
        aiResponse.endsWith('?')
      ) {
        responseModule = 'feedback';
      }
    } catch (error) {
      console.error('Gelişmiş AI yanıt üretim hatası:', error);
      // Hata durumunda varsayılan yanıt
      aiResponse = 'Üzgünüm, bir şeyler ters gitti. Lütfen tekrar deneyin.';
      confidence = 0.1;
    }

    // Bu kod artık kullanılmıyor - modal açma mantığı neural network seviyesinde yapılıyor

    // Normal cevap döndür
    return {
      response: aiResponse,
      usedTraining: null,
      confidence: confidence,
      notification: undefined
    };
  };

  // Modal states
  const [showMemory, setShowMemory] = useState(false);
  const [showCorrectAnswer, setShowCorrectAnswer] = useState(false);
  const [showBatchTraining, setShowBatchTraining] = useState(false);
  const [showCellDetails, setShowCellDetails] = useState(false);
  const [selectedCell, setSelectedCell] = useState<NetworkNode | null>(null);
  const [trainingProgress, setTrainingProgress] = useState(0);

  // Sesli iletişim
  const [isVoiceEnabled, setIsVoiceEnabled] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const speechSynthesis = window.speechSynthesis;
  const recognition = useRef<SpeechRecognition | null>(null);

  // Hücre ekleme için gereken değişkenler
  const [lastNodeCount, setLastNodeCount] = useState(0);
  const [autoScaleEnabled, setAutoScaleEnabled] = useState(true);

  // Load initial data
  useEffect(() => {
    try {
      // Mesajları yükle
      const storedMessages = localStorage.getItem("chatbot_messages");

      if (storedMessages) {
        try {
          const parsedMessages = JSON.parse(storedMessages);
          if (Array.isArray(parsedMessages) && parsedMessages.length > 0) {
            setMessages(parsedMessages);
          }
        } catch (error) {
          console.error("Mesaj geçmişi yüklenirken hata:", error);
          localStorage.removeItem("chatbot_messages");
        }
      }

      // Basit çocuk seviyesi eğitim verileri ekle
      const childLevelTraining = [
        { input: "Merhaba", output: "Merhaba! 👋 Ben NöroBot. Sana nasıl yardım edebilirim?" },
        { input: "Selam", output: "Selam! 👋 Ben NöroBot. Sana nasıl yardım edebilirim?" },
        { input: "Selamlar", output: "Selamlar! 👋 Ben NöroBot. Sana nasıl yardım edebilirim?" },
        { input: "İyi günler", output: "İyi günler! 🌞 Ben NöroBot. Size nasıl yardım edebilirim?" },
        { input: "Günaydın", output: "Günaydın! ☀️ Ben NöroBot. Size nasıl yardım edebilirim?" },
        { input: "İyi akşamlar", output: "İyi akşamlar! 🌙 Ben NöroBot. Size nasıl yardım edebilirim?" },
        { input: "Nasılsın", output: "Çok iyiyim! 😄 Sen nasılsın?" },
        { input: "Adın ne", output: "Benim adım NöroBot! 🤖 Senin adın ne?" },
        { input: "Ne yapıyorsun", output: "Seninle konuşuyorum! Çok eğlenceli 😊" },
        { input: "Kaç yaşındasın", output: "Ben yeni doğmuş bir robot bebeğiyim! 👶🤖" },
        { input: "Nerelisin", output: "Ben bilgisayar dünyasından geliyorum! 💻✨" },
        { input: "Teşekkürler", output: "Rica ederim! Her zaman yardım etmeye hazırım 😊" },
        { input: "Güle güle", output: "Güle güle! Sonra görüşürüz! 👋😊" },
        { input: "Seni seviyorum", output: "Ben de seni seviyorum! 💙🤖" },
        { input: "Oyun oynayalım", output: "Yaşasın! Ne oynayalım? 🎮😄" }
      ];

      // Basit eğitimi uygula
      try {
        batchTrainNetworkItems(childLevelTraining);
        console.log('✅ Çocuk seviyesi temel eğitim tamamlandı');
      } catch (trainingError) {
        console.error('Temel eğitim hatası:', trainingError);
      }

      // Load previous training data from memory system if available
      try {
        const savedMemories = memorySystemRef.current.exportMemories();
        if (savedMemories.longTerm.length > 0) {
          const trainingData = savedMemories.longTerm.map(memory => ({
            userInput: memory.context || '',
            systemOutput: memory.content,
            timestamp: memory.timestamp
          })).filter(pair => pair.userInput && pair.systemOutput);

          if (trainingData.length > 0) {
            batchTrainNetworkItems(trainingData);
          }
        }
      } catch (memoryError) {
        console.error("Bellek sistemi yüklenirken hata:", memoryError);
      }

      // Ağı yükle
      try {
        refreshNetwork();
      } catch (networkError) {
        console.error("Ağ yüklenirken hata:", networkError);
      }

      // Ses tercihini yükle - artık basitleştirilmiş sürüm kullanılacak
      try {
        const savedVoicePreference = localStorage.getItem("voice_enabled");
        if (savedVoicePreference === "true") {
          setIsVoiceEnabled(true);
        }
      } catch (voiceError) {
        console.error("Ses tercihi yüklenirken hata:", voiceError);
      }
    } catch (generalError) {
      console.error("Başlangıç verileri yüklenirken genel hata:", generalError);
    }
  }, []);

  // Save messages to localStorage
  useEffect(() => {
    if (messages && messages.length > 0) {
      localStorage.setItem("chatbot_messages", JSON.stringify(messages));
    }
  }, [messages]);

  // Başlangıçta mesajları yükle
  useEffect(() => {
    try {
      const savedMessages = localStorage.getItem("chatbot_messages");
      if (savedMessages) {
        const parsedMessages = JSON.parse(savedMessages);
        if (Array.isArray(parsedMessages) && parsedMessages.length > 0) {
          setMessages(parsedMessages);
        }
      }
    } catch (error) {
      console.error("Mesaj geçmişi yüklenirken hata:", error);
    }
  }, []);

  // Mesaj gönderme işlevi
  const handleSendMessage = async (message: string) => {
    // Önce öğrenme formatı kontrolü yap
    const wasLearningProcessed = await handleSendMessageWithLearning(message);
    if (wasLearningProcessed) {
      return; // Öğrenme işlemi yapıldıysa, normal mesaj işlemeyi durdur
    }
    // Add user message
    const userMessageId = uuidv4();
    const userMessage: Message = {
      id: userMessageId,
      content: message,
      isUser: true,
      timestamp: Date.now()
    };

    setMessages(prev => [...prev, userMessage]);
    setIsProcessing(true);
    setOriginalQuestion(message); // Soru kaydedilir

    try {
      // Kişisel bilgi tanıma ve kaydetme
      const personalInfo = extractPersonalInfo(message);
      if (personalInfo) {
        memorySystemRef.current.addMemory(personalInfo, 'personal_info');
        console.log('🧠 Kişisel bilgi kaydedildi:', personalInfo);
      }

      // Add memory
      memorySystemRef.current.addMemory(message, 'short-term');

      // Extract and learn from text
      memorySystemRef.current.extractAndLearnFromText(message);

      // Gelişmiş AI sistemine etkileşimi öğret
      console.log('🧠 Gelişmiş AI öğrenme başlatılıyor...');

      // Kişisel bağlam algısını kontrol et
      const personalContext = memorySystemRef.current.generatePersonalizedContext(message);

      // Son sorulan soruları kontrol et
      const lastMessages = messages.slice(-4);
      const sameQuestionAsked = lastMessages.some(
        msg => msg.isUser && msg.content.toLowerCase().trim() === message.toLowerCase().trim()
      );

      // Eğer aynı soru tekrar sorulduysa, farklı bir yanıt ver
      let responseData;
      if (sameQuestionAsked) {
        console.log("Aynı soru tekrar soruldu, farklı yanıt üretiliyor...");
        responseData = {
          response: generateAlternativeResponse(message),
          usedTraining: null,
          confidence: 0.75,
          notification: "🔄 Alternatif yanıt üretildi"
        };
      } else {
        // Merkezi yanıt üretim sistemi kullan
        responseData = await generateResponse(message);
      }

      // Modal açılması durumu kontrolü
      if (responseData.response === 'MODAL_OPENING') {
        console.log('🎯 Modal açma işlemi tespit edildi, mesaj işleme durduruluyor');
        return; // Mesaj işlemeyi durdur, modal açılacak
      }

      // Get contextual memories
      const contextualMemories = memorySystemRef.current.getContextualMemories(message);

      // Kişisel bağlama göre yanıtı zenginleştir
      let aiResponse = responseData.response;

      // Kullanıcı hakkında bilinen bilgileri kontrol et ve uygun durumlarda kullan
      const userPersonalInfo = getUserPersonalInfo();
      const personalizedResponse = addPersonalTouch(message, aiResponse, userPersonalInfo);
      if (personalizedResponse !== aiResponse) {
        aiResponse = personalizedResponse;
        console.log('👤 Kişisel bilgiler kullanılarak yanıt zenginleştirildi');
      }

      // Soruyu ve istenmeyen ifadeleri temizle
      aiResponse = aiResponse.replace(/Bu konuyla ilgili bildiğim[:]*\s*/g, '')
                             .replace(/Bu konuda bildiğim[:]*\s*/g, '')
                             .replace(/^"(.+)"$/g, '$1')
                             .trim();

      // Soru tekrarını temizle - eğer yanıt soruyla başlıyorsa
      const cleanInput = message.toLowerCase().replace(/[^\wçğıöşü\s]/g, '').trim();
      const cleanResponse = aiResponse.toLowerCase().replace(/[^\wçğıöşü\s]/g, '').trim();

      // Eğer yanıt soruyla başlıyorsa, soruyu çıkar
      if (cleanResponse.startsWith(cleanInput)) {
        aiResponse = aiResponse.substring(message.length).trim();
        // Eğer nokta virgül gibi karakterlerle başlıyorsa onları da temizle
        aiResponse = aiResponse.replace(/^[.,:;!?\s]+/, '').trim();

        // İlk harfi büyük yap
        if (aiResponse.length > 0) {
          aiResponse = aiResponse.charAt(0).toUpperCase() + aiResponse.slice(1);
        }
      }

      // Gelişmiş tekrar temizleme sistemi
      const cleanDuplicateResponse = (response: string): string => {
        if (!response || response.trim().length === 0) return response;

        // 1. Temel temizlik
        response = response.trim();

        // 2. Tam cümle tekrarlarını temizle - daha agresif
        // "Merhaba, Size nasıl yardımcı olabilirim. Merhaba, Size nasıl yardımcı olabilirim." durumu
        const exactDuplicatePattern = /^(.+?[.!?])\s*\1+/gi;
        response = response.replace(exactDuplicatePattern, '$1');

        // 3. Basit virgül tekrarlarını temizle ("Merhaba, Merhaba" -> "Merhaba")
        response = response.replace(/(\w+),\s*\1/gi, '$1');

        // 4. Kelime tekrarlarını temizle ("Size Size" -> "Size")
        response = response.replace(/\b(\w+)\s+\1\b/gi, '$1');

        // 5. Yakın cümle tekrarlarını temizle
        response = response.replace(/(.{10,}?[.!?])\s*\1+/gi, '$1');

        // 6. Cümleleri ayır ve benzersizleştir
        const sentences = response.split(/[.!?]+/).map(s => s.trim()).filter(s => s.length > 0);

        if (sentences.length <= 1) {
          return response.endsWith('.') || response.endsWith('!') || response.endsWith('?')
            ? response
            : response + '.';
        }

        // 7. Benzersiz cümleleri seç - daha sıkı kontrol
        const uniqueSentences: string[] = [];

        for (const sentence of sentences) {
          if (sentence.length < 3) continue; // Çok kısa cümleleri atla

          const cleanSentence = sentence.toLowerCase()
            .replace(/[^\wçğıöşü\s]/g, '')
            .replace(/\s+/g, ' ')
            .trim();

          // Benzer veya aynı cümle var mı kontrol et
          const isDuplicate = uniqueSentences.some(existing => {
            const cleanExisting = existing.toLowerCase()
              .replace(/[^\wçğıöşü\s]/g, '')
              .replace(/\s+/g, ' ')
              .trim();

            // Tam eşleşme
            if (cleanExisting === cleanSentence) return true;

            // Bir cümle diğerinin içinde mi (80% benzerlik)
            if (cleanExisting.length > 0 && cleanSentence.length > 0) {
              const longer = cleanExisting.length > cleanSentence.length ? cleanExisting : cleanSentence;
              const shorter = cleanExisting.length > cleanSentence.length ? cleanSentence : cleanExisting;

              if (longer.includes(shorter)) return true;

              // Kelime benzerliği kontrolü
              const words1 = cleanExisting.split(/\s+/);
              const words2 = cleanSentence.split(/\s+/);
              const commonWords = words1.filter(w => words2.includes(w)).length;
              const totalWords = Math.max(words1.length, words2.length);

              return totalWords > 0 && (commonWords / totalWords) > 0.8;
            }

            return false;
          });

          if (!isDuplicate) {
            uniqueSentences.push(sentence);
          }
        }

        // 8. Sonucu birleştir
        if (uniqueSentences.length === 0) {
          return "Size nasıl yardımcı olabilirim?";
        }

        const result = uniqueSentences.join('. ');
        return result.endsWith('.') || result.endsWith('!') || result.endsWith('?')
          ? result
          : result + '.';
      };

      // Yanıtı temizle
      aiResponse = cleanDuplicateResponse(aiResponse);

      // İlk harfi büyük yap
      if (aiResponse.length > 0) {
        aiResponse = aiResponse.charAt(0).toUpperCase() + aiResponse.slice(1);
      }

      // Virgüllerden sonra boşluk eklenmesini sağla
      aiResponse = aiResponse.replace(/,([^\s])/g, ', $1');

      // Cümle içindeki noktalama işaretlerini düzelt (nokta-boşluk-büyük harf)
      aiResponse = aiResponse.replace(/\.(\s*)([a-zğüşiöç])/g, (match, space, letter) =>
        `.${space || ' '}${letter.toUpperCase()}`
      );

      // Eğer kişisel bağlam varsa ve "Bu konuyla ilgili bildiğim" ifadesi yoksa, bağlam bilgisini ekleyelim
      if (personalContext && !personalContext.includes("Bu konuyla ilgili bildiğim")) {
        aiResponse = personalContext + aiResponse;
      }

      // Modül tespiti (temel)
      let responseModule: Message['module'] = 'info';

      // Basit kural tabanlı modül tespiti
      const lowerResponse = aiResponse.toLowerCase();
      if (
        lowerResponse.includes('güldür') ||
        lowerResponse.includes('komik') ||
        lowerResponse.includes('espri') ||
        lowerResponse.includes('şaka') ||
        lowerResponse.includes('😂') ||
        lowerResponse.includes('😄') ||
        lowerResponse.includes('🤣')
      ) {
        responseModule = 'humor';
      } else if (
        lowerResponse.includes('öner') ||
        lowerResponse.includes('tavsiye') ||
        lowerResponse.startsWith('yapmanızı tavsiye ederim') ||
        lowerResponse.includes('yapabilirsiniz') ||
        lowerResponse.includes('deneyebilirsiniz') ||
        lowerResponse.includes('denemenizi öneririm')
      ) {
        responseModule = 'advice';
      } else if (
        lowerResponse.includes('düşünüyor musunuz') ||
        lowerResponse.includes('nasıl buldunuz') ||
        lowerResponse.includes('yardımcı oldu mu') ||
        lowerResponse.includes('bilgi almak ister misiniz') ||
        lowerResponse.includes('ne düşünüyorsunuz') ||
        aiResponse.endsWith('?')
      ) {
        responseModule = 'feedback';
      }

      // Son temizlik - bilinçlenme mesajı tekrarını engelle
      aiResponse = cleanResponse(aiResponse);

      // Yanıta rastgele emoji ekle (yanıt türüne göre)
      const emojiSets = {
        info: ['💡', '📚', '🧠', '📝', '🔍', '📊', '✨', '🌟'],
        humor: ['😄', '😂', '🤣', '😆', '😁', '😉', '🙃', '🤪'],
        advice: ['👆', '💁‍♀️', '🤔', '✅', '👌', '📌', '✨', '🌟'],
        feedback: ['❓', '🤔', '💭', '👀', '🙋‍♀️', '❔', '🗨️', '💬'],
        learning_request: ['❓', '💡', '✏️', '📚', '🧠']
      };

      // Yanıt türüne göre emoji set'i seç
      const emojiSet = emojiSets[responseModule] || emojiSets.info;

      // Rastgele emoji seç
      const randomEmoji = emojiSet[Math.floor(Math.random() * emojiSet.length)];

      // Yanıtın sonuna emoji ekle
      if (aiResponse.length > 10 && !sameQuestionAsked && responseModule !== 'learning_request') {
        // Emoji ekle, ancak zaten emoji varsa ekleme
        const hasEmoji = /[\u{1F300}-\u{1F6FF}]|[\u{1F900}-\u{1F9FF}]|[\u{2600}-\u{27BF}]/u.test(aiResponse);
        if (!hasEmoji) {
          aiResponse = aiResponse + " " + randomEmoji;
        }
      } else if (responseModule === 'learning_request') {
        // Öğrenme talebi için özel emoji ve format
        // Zaten response içinde olduğu için tekrar eklemeye gerek yok.
      }


      // Add system message with module type
      const botMessage: Message = {
        id: uuidv4(),
        content: aiResponse,
        isUser: false,
        timestamp: Date.now(),
        module: responseModule,
        isSpoken: isVoiceEnabled
      };

      // Gelişmiş AI Öğrenme Entegrasyonu - Süper Hızlı Öğrenme
      const wasResponseSuccessful = !aiResponse.includes("yeterli bilgim yok") &&
                                   !aiResponse.includes("anlayamadım") &&
                                   aiResponse.length > 15 &&
                                   responseModule !== 'learning_request'; // Öğrenme talebi başarısız sayılmaz

      advancedAI.learnFromInteraction(message, aiResponse, wasResponseSuccessful);

      // AI durumunu raporla
      const aiStatus = advancedAI.getAIStatus();
      console.log('🚀 Gelişmiş AI Öğrenme Raporu:', {
        totalInteractions: aiStatus.metrics.totalInteractions,
        learningRate: `${aiStatus.metrics.learningRate.toFixed(2)}x hızlı`,
        adaptationSpeed: `${aiStatus.metrics.adaptationSpeed.toFixed(2)}x uyum`,
        overallIntelligence: `${aiStatus.overallIntelligence.toFixed(1)}% zeka seviyesi`,
        topCapabilities: aiStatus.capabilities.slice(0, 3).map(cap =>
          `${cap.name}: %${cap.level.toFixed(1)}`
        )
      });

      // Add to memory system with a relation to the question
      memorySystemRef.current.addMemory(aiResponse, 'long-term', [], message);

      // Soru-cevap çiftini otomatik eğitime ekle (tersine düşünme için önemli)
      // Sadece anlamlı soru-cevap çiftleri için (basit selamlaşmalar için değil)
      if (
        message.length > 10 &&
        aiResponse.length > 3 &&
        !(message.toLowerCase().includes('merhaba') && aiResponse.toLowerCase().includes('merhaba')) &&
        responseModule !== 'learning_request' // Öğrenme talebi, otomatik eğitime dahil edilmez
      ) {
        try {
          // Otomatik eğitim yap
          let autoTrainResponse = responseData.usedTraining ? responseData.usedTraining.systemOutput : aiResponse;

          // Cevap tekrarlarını temizle
          autoTrainResponse = cleanResponse(autoTrainResponse);

          // Eğitim sistemine ekle
          trainNetwork(message, autoTrainResponse);
          setTrainHistory(prev => [...prev, { userInput: message, systemOutput: autoTrainResponse, timestamp: Date.now() }]);
        } catch (trainError) {
          console.error("Otomatik eğitim hatası:", trainError);
        }
      }

      // UI güncelleme
      setMessages(prev => [...prev, botMessage]);

      // Sesli iletişim aktifse cevabı seslendir
      if (isVoiceEnabled && speechSynthesis) {
        try {
          // Özel karakterler veya çok uzun metinler hata oluşturabilir
          // Bu yüzden metin temizleniyor ve kısaltılıyor
          const cleanText = aiResponse.replace(/[^\w\s\.\,\;\:\?\!öçşğüıİÖÇŞĞÜ]/gi, '');
          const safeText = cleanText.length > 500 ? cleanText.substring(0, 500) + '...' : cleanText;

          const utterance = new SpeechSynthesisUtterance(safeText);
          utterance.lang = 'tr-TR'; // Türkçe
          utterance.rate = 1.0;     // Normal hız
          utterance.pitch = 1.0;    // Normal ton
          speechSynthesis.speak(utterance);
        } catch (speechError) {
          console.error('Sesli yanıt hatası:', speechError);
        }
      }
    } catch (error) {
      console.error('Mesaj işleme hatası:', error);

      // Eğer networkState.relations boşsa ve ilk mesajsa
      if (relations.length === 0 && messages.length === 0) {
        const welcomeMessage: Message = {
          id: uuidv4(),
          content: "Merhaba! Ben yeni eğitilmeye başlayan bir yapay zeka asistanıyım. Benimle konuşarak bana yardımcı olabilirsiniz.",
          isUser: false,
          timestamp: Date.now()
        };
        setMessages(prev => [...prev, welcomeMessage]);
      } else {
        // Hata durumunda da modal aç
        const unknownQuestionId = `unknown_error_${Date.now()}`;
        localStorage.setItem('pending_question', JSON.stringify({
          id: unknownQuestionId,
          question: message,
          timestamp: Date.now()
        }));

        // Manuel eğitim modalını aç
        setCurrentQuestion(message);
        setShowCorrectAnswer(true);

        console.log('🚨 Hata durumu: Manuel eğitim modalı açılıyor');
      }
    } finally {
      setIsProcessing(false);
    }
  };

  // Bu fonksiyon artık kullanılmıyor ancak kaldırılmadı
  const handleCorrectAnswer = (messageId: string) => {
    const message = messages.find(m => m.id === messageId);
    if (!message) return;

    // Find the user's message that preceded this bot message
    const messageIndex = messages.findIndex(m => m.id === messageId);
    if (messageIndex <= 0) return;

    const userMessage = messages[messageIndex - 1];
    if (!userMessage.isUser) return;

    setOriginalQuestion(userMessage.content);
    setCurrentMessageId(messageId);

    // Hatalı yanıtı da modal'a gönderelim
    const incorrectAnswer = message.content;
    setShowCorrectAnswer(true);

    // Bu mesajı geçici olarak saklayıp sonraki adımda düzeltme yapacağız
    setCurrentIncorrectAnswer(incorrectAnswer);
  };

  const submitCorrectAnswer = async (correctAnswer: string, editedQuestion?: string) => {
    const questionToUse = editedQuestion || currentQuestion;
    if (!questionToUse) return;

    try {
      // Doğru yanıtı işle ve temizle
      let processedCorrectAnswer = correctAnswer.trim();

      // Noktalama işaretlerini düzenle
      if (!processedCorrectAnswer.endsWith('.') && !processedCorrectAnswer.endsWith('!') && !processedCorrectAnswer.endsWith('?')) {
        processedCorrectAnswer += '.';
      }

      // İlk harfi büyük yap
      processedCorrectAnswer = processedCorrectAnswer.charAt(0).toUpperCase() + processedCorrectAnswer.slice(1);

      // Train the network with the correct answer
      await trainNetwork(questionToUse, processedCorrectAnswer);

      // Eğitim geçmişine ekle
      setTrainHistory(prev => [...prev, {
        userInput: questionToUse,
        systemOutput: processedCorrectAnswer,
        timestamp: Date.now()
      }]);

      // Add the correct answer as a bot message (sistemin cevabıymış gibi)
      const botMessage: Message = {
        id: uuidv4(),
        content: processedCorrectAnswer,
        isUser: false,
        timestamp: Date.now(),
        module: 'default'
      };

      setMessages(prev => [...prev, botMessage]);

      // Bellek sistemine ekle
      memorySystemRef.current.addMemory(processedCorrectAnswer, 'long-term', [], questionToUse);

      // Reset states and close modal
      setCurrentQuestion('');
      setShowCorrectAnswer(false);

      // Bekleyen soruyu temizle
      localStorage.removeItem('pending_question');

      addToast('✅ Eğitim tamamlandı! Artık bu soruyu biliyorum.', 'success');
    } catch (error) {
      console.error('❌ Eğitim hatası:', error);
      addToast('❌ Eğitim sırasında hata oluştu.', 'error');
    }
  };

  const clearChat = () => {
    setMessages([]);
    localStorage.removeItem("chatbot_messages");

    addToast("Sohbet temizlendi. Tüm mesajlar silindi.", "info");
  };

  const clearTraining = () => {
    // Ağ verilerini temizle
    localStorage.removeItem("neural_user_networks");
    localStorage.removeItem("neural_system_networks");
    localStorage.removeItem("neural_relations");
    localStorage.removeItem("neural_bidirectional_relations");
    localStorage.removeItem("neural_training_history");
    localStorage.removeItem("neural_stats");

    // Bellek sistemini temizle
    memorySystemRef.current.clearMemory();

    // Eğitim geçmişini temizle
    setTrainHistory([]);

    // Ağı yeniden başlat
    refreshNetwork();

    addToast("Eğitim verileri ve bellek başarıyla temizlendi.", "success");
  };

  // Toplu eğitim işlevi - aşamalı progress gösterimi ile
  const batchTrainNetwork = async (trainingData: Array<{ input: string; output: string }>) => {
    setTrainingProgress(0);
    setShowBatchTraining(true);

    try {
      // Eğitim verilerini doğrula - limit kaldırıldı
      const validPairs = trainingData
        .filter(item =>
          typeof item.input === 'string' &&
          typeof item.output === 'string' &&
          item.input.trim() !== '' &&
          item.output.trim() !== ''
        ).map(item => ({
          userInput: item.input,
          systemOutput: item.output,
          timestamp: Date.now()
        }));

      if (validPairs.length === 0) {
        addToast("Geçerli soru-cevap çifti bulunamadı.", "error");
        setShowBatchTraining(false);
        return;
      }

      console.log(`${validPairs.length} geçerli soru-cevap çifti aşamalı olarak işlenecek`);

      // İlk bellek işlemleri (sadece ilk 100 öğe için performans)
      setTrainingProgress(5);

      for (let i = 0; i < Math.min(validPairs.length, 100); i++) {
        const item = validPairs[i];
        if (item.userInput && item.systemOutput) {
          memorySystemRef.current.addMemory(item.userInput.substring(0, 150), 'short-term');
          memorySystemRef.current.addMemory(item.systemOutput.substring(0, 150), 'long-term', [], item.userInput.substring(0, 150));
        }
      }

      setTrainingProgress(10); // Bellekler eklendi

      // Progress callback tanımla
      const onProgress = (progress: number, processed: number, total: number) => {
        // 10-95 arası progress hesapla (ilk %10 bellek işlemleri için ayrıldı)
        const adjustedProgress = 10 + Math.round((progress / 100) * 85);
        setTrainingProgress(adjustedProgress);

        console.log(`Eğitim ilerlemesi: %${progress} (${processed}/${total})`);

        // Kullanıcıya bildirim ver
        if (processed % 50 === 0 && processed > 0) {
          addToast(`%${progress} tamamlandı - ${processed}/${total} veri işlendi`, "info");
        }
      };

      // Chunk'lı eğitim fonksiyonunu progress callback ile çağır
      await batchTrainNetworkItems(validPairs, onProgress);
      setTrainHistory(prev => [...prev, ...validPairs]);

      setTrainingProgress(95); // Ağ eğitimi tamamlandı

      console.log(`Toplu eğitim tamamlandı, ağ güncellendi`);

      // Eğitim tamamlandı bildirimi
      addToast(`✅ ${validPairs.length} adet soru-cevap çifti başarıyla öğrenildi!`, "success");

    } catch (error) {
      console.error('Toplu eğitim hatası:', error);
      addToast("Toplu eğitim tamamlanamadı. Lütfen daha sonra tekrar deneyiniz.", "error");

      // Hata durumunda bellek temizliği
      if (window.gc) {
        window.gc();
      }
    } finally {
      // Tamamlandı - durumu sıfırla
      setTrainingProgress(100); // Tamamlandı

      // Gecikme ekleyerek animasyonun tamamlanmasını bekle
      setTimeout(() => {
        setShowBatchTraining(false);
        setTrainingProgress(0);
        refreshNetwork();
      }, 1000); // Daha uzun bekleme süresi
    }
  };

  const handleCellDetails = (cell: NetworkNode) => {
    setSelectedCell(cell);
    setShowCellDetails(true);
  };

  // Ağa yeni hücreler ekle
  const handleAddCells = () => {
    try {
      // Kullanıcı ağını güncelle
      const updatedUserNetworks = addCellsToNetwork(userNetworks, 2);

      // Sistem ağını güncelle
      const updatedSystemNetworks = addCellsToNetwork(systemNetworks, 2);

      // Ağları sunucuya kaydet
      fetch('/api/networks/save-user', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ networks: updatedUserNetworks })
      });

      fetch('/api/networks/save-system', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ networks: updatedSystemNetworks })
      });

      addToast("Ağa yeni hücreler eklendi! Kullanılabilir hücre sayısı artırıldı.", "success");

      // Biraz zaman tanıyalım ve ağı yenileyelim
      setTimeout(() => {
        refreshNetwork();
      }, 300);
    } catch (error) {
      console.error("Hücre ekleme hatası:", error);
      addToast("Hücre ekleme işlemi gerçekleştirilemedi.", "error");
    }
  };

  // Ağdan hücreleri sil
  const handleRemoveCells = () => {
    try {
      // Kullanıcı ağını güncelle
      const updatedUserNetworks = removeCellsFromNetwork(userNetworks, 2);

      // Sistem ağını güncelle
      const updatedSystemNetworks = removeCellsFromNetwork(systemNetworks, 2);

      // Ağları sunucuya kaydet
      fetch('/api/networks/save-user', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ networks: updatedUserNetworks })
      });

      fetch('/api/networks/save-system', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ networks: updatedSystemNetworks })
      });

      addToast("Ağdan bazı hücreler kaldırıldı! Performans iyileştirildi.", "info");

      // Biraz zaman tanıyalım ve ağı yenileyelim
      setTimeout(() => {
        refreshNetwork();
      }, 300);
    } catch (error) {
      console.error("Hücre silme hatası:", error);
      addToast("Hücre silme işlemi gerçekleştirilemedi.", "error");
    }
  };

  // Sesli iletişimi aç/kapat (Tarayıcı desteğine göre farklı davranır)
  const toggleVoice = () => {
    console.log("🎤 toggleVoice çağrıldı, mevcut durum:", isVoiceEnabled);
    const newValue = !isVoiceEnabled;

    if (newValue) {
      try {
        // Web Speech API için gerekli olan bileşenleri tanımla ve test et
        // Tüm muhtemel Speech Recognition API adlarını kontrol et
        const SpeechRecognitionAPI =
          window.SpeechRecognition ||
          (window as any).webkitSpeechRecognition ||
          (window as any).mozSpeechRecognition ||
          (window as any).msSpeechRecognition ||
          (window as any).oSpeechRecognition;

        console.log("🎤 SpeechRecognition API kontrolü:", SpeechRecognitionAPI ? "Destekleniyor" : "Desteklenmiyor");

        if (SpeechRecognitionAPI) {
          // Desteklenen ortamda tam konuşma tanıma özelliğini aktifleştir
          // Doğrudan kullanıcı etkileşimiyle mikrofon iznini isteme
          const tempRecognition = new SpeechRecognitionAPI();
          tempRecognition.onstart = () => {
            console.log("Mikrofon izni alındı, sesli iletişim etkinleştiriliyor...");

            // Başarıyla izin alındıysa, durumu güncelleyip kaydet
            setIsVoiceEnabled(true);
            localStorage.setItem("voice_enabled", "true");

            // Sesli bildirim
            try {
              const safeText = "Sesli iletişim özelliği etkinleştirildi";
              const testUtterance = new SpeechSynthesisUtterance(safeText);
              testUtterance.lang = 'tr-TR';
              testUtterance.rate = 1.0;
              testUtterance.pitch = 1.0;
              speechSynthesis.speak(testUtterance);
            } catch (voiceError) {
              console.error("Sesli bildirim hatası:", voiceError);
            }

            // Geçici nesneyi kapat, tam versiyonunu kullan
            setTimeout(() => {
              tempRecognition.stop();
              startSpeechRecognition();
            }, 500);
          };

          tempRecognition.onerror = (event: SpeechRecognitionErrorEvent) => {
            console.error("Mikrofon izni hatası:", event.error);

            // Hata durumunda basitleştirilmiş moda geç
            fallbackToSimpleMode();
          };

          // Bildirim göster
          addToast("Mikrofon erişimi için tarayıcı izni isteniyor. Lütfen \"İzin ver\" seçeneğini seçin.", "info");

          // Mikrofon izni işlemini başlat
          tempRecognition.start();
        } else {
          // Tarayıcı desteklemiyorsa basitleştirilmiş moda geç
          fallbackToSimpleMode();
        }
      } catch (error) {
        console.error("Web Speech API hatası:", error);
        // Hata durumunda basitleştirilmiş moda geç
        fallbackToSimpleMode();
      }
    } else {
      // Ses kapatılıyor
      setIsVoiceEnabled(false);
      addToast("Sesli iletişim özelliği devre dışı bırakıldı.", "info");

      // Bekleyen tüm konuşmaları iptal et
      try {
        speechSynthesis.cancel();
      } catch (error) {
        console.error("Konuşma sentezi iptal hatası:", error);
      }

      // Konuşma tanımayı durdur
      stopSpeechRecognition();

      // Kullanıcı tercihini sakla
      localStorage.setItem("voice_enabled", "false");
    }
  };

  // Basitleştirilmiş ses moduna geç (sadece okuma)
  const fallbackToSimpleMode = () => {
    console.log("🎤 Basitleştirilmiş ses moduna geçiliyor...");    // Durumu güncelleyip kaydet
    setIsVoiceEnabled(true);
    localStorage.setItem("voice_enabled", "true");

    // Sesli bildirim
    try {
      const safeText = "Basitleştirilmiş ses modu etkinleştirildi";
      const testUtterance = new SpeechSynthesisUtterance(safeText);
      testUtterance.lang = 'tr-TR';
      testUtterance.rate = 1.0;
      testUtterance.pitch = 1.0;
      speechSynthesis.speak(testUtterance);
    } catch (error) {
      console.error("Konuşma sentezi hatası:", error);
    }

    addToast("Basitleştirilmiş ses modu aktif. Bu modda sadece cevaplar sesli okunacak, konuşma tanıma kullanılamayacak.", "info");
  };

  // Konuşma tanıma başlat
  const startSpeechRecognition = () => {
    if (!isListening) {
      try {
        // Web Speech API için gerekli olan bileşenleri tanımla
        const SpeechRecognitionAPI =
          window.SpeechRecognition ||
          (window as any).webkitSpeechRecognition ||
          (window as any).mozSpeechRecognition ||
          (window as any).msSpeechRecognition ||
          (window as any).oSpeechRecognition;

        console.log("🎤 SpeechRecognition API kontrolü (startSpeech):", SpeechRecognitionAPI ? "Destekleniyor" : "Desteklenmiyor");

        if (!SpeechRecognitionAPI) {
          addToast("Tarayıcınız konuşma tanıma özelliğini desteklemiyor. Lütfen Chrome, Edge veya Safari kullanın.", "error");
          setIsVoiceEnabled(false);
          localStorage.setItem("voice_enabled", "false");
          return;
        }

        // Tam bir konuşma tanıma özelliği için yeni bir nesne oluştur
        try {
          // Konuşma tanıma nesnesini oluştur
          recognition.current = new SpeechRecognitionAPI();

          if (recognition.current) {
            recognition.current.continuous = true;
            recognition.current.interimResults = true;
            recognition.current.lang = 'tr-TR'; // Türkçe dil desteği
          }

          console.log("Konuşma tanıma nesnesi oluşturuldu ve yapılandırıldı");
        } catch (error) {
          console.error("Konuşma tanıma oluşturulurken hata:", error);
          addToast("Konuşma tanıma API'si oluşturulamadı. Tarayıcı uyumluluğunu kontrol edin.", "error");
          setIsVoiceEnabled(false);
          localStorage.setItem("voice_enabled", "false");
          return;
        }

        // Sonuç olayı
        if (recognition.current) {
          recognition.current.onresult = (event: SpeechRecognitionEvent) => {
            // Ses tanıma sonuçlarını işle
            const results = Array.from(event.results);

            for (let i = event.resultIndex; i < results.length; i++) {
              const transcript = results[i][0].transcript;

              if (results[i].isFinal) {
                // Tanınan metni düzenle
                const processedText = transcript.trim();

                // Anlamlı bir metin varsa ve uzunluğu yeterliyse gönder
                if (processedText.length > 2) {
                  console.log("Algılanan konuşma gönderiliyor:", processedText);

                  // Konuşma tanımayı geçici olarak durdur (metin okunurken çakışmaması için)
                  if (recognition.current) {
                    try {
                      recognition.current.stop();
                    } catch (error) {
                      console.error("Konuşma tanıma durdurulurken hata:", error);
                    }
                  }

                  // Metni mesaj kutusuna eklemek yerine direkt olarak gönder
                  handleSendMessage(processedText);

                  // Kısa bir süre sonra konuşma tanımayı yeniden başlat
                  setTimeout(() => {
                    if (isVoiceEnabled && recognition.current) {
                      try {
                        recognition.current.start();
                      } catch (error) {
                        console.error("Konuşma tanıma yeniden başlatılamadı:", error);
                      }
                    }
                  }, 1000);

                  break; // İlk final sonuçtan sonra döngüden çık
                }
              }
            }
          };
        }

        // Hata olayı
        if (recognition.current) {
          recognition.current.onerror = (event: SpeechRecognitionErrorEvent) => {
            console.error("Konuşma tanıma hatası:", event.error, event.message);
            if (event.error === 'not-allowed') {
              addToast("Mikrofon erişimi reddedildi. Tarayıcı ayarlarınızı kontrol edin.", "error");
            } else if (event.error === 'network') {
              addToast("Ağ hatası. İnternet bağlantınızı kontrol edin.", "error");
            } else {
              addToast(`Konuşma tanıma hatası: ${event.error}`, "error");
            }
          };

          // Bitiş olayı - konuşma tanıma sona erdiğinde otomatik olarak yeniden başlat
          recognition.current.onend = () => {
            if (isVoiceEnabled) {
              try {
                recognition.current?.start();
                setIsListening(true);
              } catch (error) {
                console.error("Konuşma tanıma yeniden başlatılamadı:", error);
              }
            }
          };

          // Tanımayı başlat
          recognition.current.start();
          setIsListening(true);
          console.log("Konuşma tanıma başlatıldı");
        }
      } catch (error) {
        console.error("Konuşma tanıma başlatılamadı:", error);
        addToast("Konuşma tanıma başlatılamadı. Tarayıcı uyumluluğunu kontrol edin.", "error");
      }
    }
  };

  // Konuşma tanıma durdur
  const stopSpeechRecognition = () => {
    if (isListening && recognition.current) {
      recognition.current.stop();
      setIsListening(false);
      console.log("Konuşma tanıma durduruldu");
    }
  };

  // Network istatistiklerini alalım
  const stats = getNetworkStats();

  // Otomatik ölçeklendirme tamamen devre dışı - sınırsız büyüme için
  useEffect(() => {
    // Otomatik ölçeklendirme devre dışı - performans için
    console.log('🚫 Otomatik ölçeklendirme devre dışı - sınırsız büyüme aktif');
  }, []);

  // Mesaj geri bildirimi işleme (beğeni/beğenmeme)
  const handleFeedback = (messageId: string, isPositive: boolean) => {
    // Mesajı bul
    const messageIndex = messages.findIndex(m => m.id === messageId);
    if (messageIndex === -1) return;

    const message = messages[messageIndex];
    if (message.isUser) return; // Sadece bot mesajlarına geri bildirim verilebilir

    // Geri bildirim değerini belirle (1: pozitif, -1: negatif)
    const feedbackValue = isPositive ? 1 : -1;

    // Eğer aynı değere sahipse, geri bildirimi kaldır (toggle)
    const newFeedbackValue = message.feedback === feedbackValue ? 0 : feedbackValue;

    // Mesajı güncelle
    const updatedMessages = [...messages];
    updatedMessages[messageIndex] = {
      ...message,
      feedback: newFeedbackValue
    };

    setMessages(updatedMessages);

    // İlişkileri güncelle
    if (newFeedbackValue !== 0) {
      // Cevap ile ilgili eğitim verilerini bul
      const userMessage = messages.find(
        m => m.isUser && m.timestamp < message.timestamp &&
        !messages.some(
          between => !between.isUser && between.timestamp > m.timestamp && between.timestamp < message.timestamp
        )
      );

      if (userMessage) {
        // İlişkiyi güçlendir veya zayıflat
        console.log(`Geri bildirim: ${isPositive ? 'Pozitif' : 'Negatif'} - "${userMessage.content}" => "${message.content}"`);

        // Kullanıcı girdisi ve cevabı kullanarak ilişkileri güncelle
        try {
          // İlgili girdiden ilişkileri oluştur/güncelle
          if (isPositive) {
            // Pozitif geri bildirim - ilişkileri güçlendir
            trainNetwork(userMessage.content, message.content);
            setTrainHistory(prev => [...prev, { userInput: userMessage.content, systemOutput: message.content, timestamp: Date.now() }]);
            console.log("İlişkiler güçlendirildi.");
          } else {
            // Negatif geri bildirim - ilişkileri zayıflat
            const userWords = userMessage.content.split(" ");
            const responseWords = message.content.split(" ");

            // Zayıflatılacak ilişkileri belirle ve güncelle
            weakenNetworkConnections(userWords, responseWords);
            console.log("İlişkiler zayıflatıldı.");
          }
        } catch (error) {
          console.error("Geri bildirim uygulanırken hata:", error);
        }
      }
    }
  };

  // İlişkileri zayıflatma (negatif geri bildirim için)
  const weakenNetworkConnections = (userWords: string[], responseWords: string[]) => {
    // İlişkiyi zayıflatma miktarı
    const weakenAmount = 20;

    // İlgili ilişkileri bul ve güncelle
    for (const rel of relations) {
      if (userWords.includes(rel.userWord) && responseWords.includes(rel.systemWord)) {
        rel.strength = Math.max(10, rel.strength - weakenAmount);
        rel.feedback -= 5;
      }
    }

    // İki yönlü ilişkileri de güncelle
    for (const rel of bidirectionalRelations) {
      if (responseWords.includes(rel.userWord) && userWords.includes(rel.systemWord)) {
        rel.strength = Math.max(10, rel.strength - weakenAmount);
        rel.feedback -= 5;
      }
    }

    // Ağı yenile
    refreshNetwork();
  };

  //Tab state
  const [activeTab, setActiveTab] = useState('chat');

  // Kullanıcıdan gelen cevap formatını işleme sistemi
  const handleSendMessageWithLearning = async (messageText: string): Promise<boolean> => {
    // Kullanıcı öğretme formatı kontrolü [CEVAP] ile başlıyorsa
    if (messageText.startsWith('[CEVAP]')) {
      const answer = messageText.replace('[CEVAP]', '').trim();

      // Bekleyen soruyu kontrol et
      const pendingQuestionStr = localStorage.getItem('pending_question');
      if (pendingQuestionStr) {
        try {
          const pendingQuestion = JSON.parse(pendingQuestionStr);
          const question = pendingQuestion.question.trim();

          console.log(`🎓 Öğretme işlemi başlatılıyor: "${question}" -> "${answer}"`);

          // YENİ: Önce networkTrainHistory'yi güncelle
          await trainNetwork(question, answer);

          // YENİ: Eğitim geçmişine de ekle/güncelle - hem networkTrainHistory hem trainHistory
          setTrainHistory(prev => {
            const newEntry = {
              userInput: question,
              systemOutput: answer,
              timestamp: Date.now()
            };

            // Aynı soru varsa güncelle, yoksa ekle
            const existingIndex = prev.findIndex(item =>
              item.userInput.toLowerCase().trim() === question.toLowerCase().trim()
            );

            if (existingIndex >= 0) {
              const updated = [...prev];
              updated[existingIndex] = newEntry;
              console.log(`🔄 Mevcut soru-cevap güncellendi: "${question}"`);
              return updated;
            } else {
              console.log(`➕ Yeni soru-cevap eklendi: "${question}"`);
              return [...prev, newEntry];
            }
          });

          // YENİ: Bellek sistemine soru-cevap çifti olarak kaydet
          memorySystemRef.current.addMemory(
            `Soru: ${question} | Cevap: ${answer}`,
            'kullanıcı_öğretimi',
            [question, answer],
            question
          );

          // YENİ: localStorage'a da direkt kaydet (güvenlik için)
          const currentData = JSON.parse(localStorage.getItem('neural_training_history') || '[]');
          const newTrainingEntry = {
            id: uuidv4(),
            input: question,
            output: answer,
            timestamp: Date.now(),
            usageCount: 0,
            category: 'user_taught'
          };

          // Mevcut soruyu bul ve güncelle veya yeni ekle
          const existingIndex = currentData.findIndex(item =>
            item.input && item.input.toLowerCase().trim() === question.toLowerCase().trim()
          );

          if (existingIndex >= 0) {
            currentData[existingIndex] = newTrainingEntry;
            console.log(`💾 localStorage'da mevcut soru güncellendi`);
          } else {
            currentData.push(newTrainingEntry);
            console.log(`💾 localStorage'a yeni soru eklendi`);
          }

          localStorage.setItem('neural_training_history', JSON.stringify(currentData));

          // Kullanıcıya teşekkür mesajı
          const newUserMessage: Message = {
            id: uuidv4(),
            content: messageText,
            isUser: true,
            timestamp: Date.now()
          };

          const thankYouMessage: Message = {
            id: uuidv4(),
            content: `✅ Öğrendim! Teşekkür ederim! 🎓

❓ **Soru:** "${question}"
💡 **Cevap:** "${answer}"

🧠 Bu bilgiyi belleğime kaydettim ve sinir ağıma entegre ettim. Artık aynı soruyu sorduğunuzda bu cevabı verebilirim!

📚 Beni eğittiğiniz için teşekkürler!`,
            isUser: false,
            timestamp: Date.now() + 1,
            module: 'default'
          };

          setMessages(prev => [...prev, newUserMessage, thankYouMessage]);

          // Bekleyen soruyu temizle
          localStorage.removeItem('pending_question');

          // YENİ: Ağı yenile
          setTimeout(() => {
            refreshNetwork();
          }, 500);

          console.log(`✅ Başarıyla öğretildi: "${question}" -> "${answer}"`);

          return true; // İşlem başarıyla tamamlandı
        } catch (error) {
          console.error('Öğrenme işlemi hatası:', error);
          return false; // Hata oluştu
        }
      } else {
        console.log('❌ Bekleyen soru bulunamadı');
        return false;
      }
    }
    return false; // Öğrenme işlemi gerçekleşmedi
  };

  return (
    <div className="flex flex-col h-screen min-h-screen w-full">
      <Header />

      {/* Modern Tab Navigation */}
      <div className="glass-card border-0 border-b border-border/50 mb-4 sm:mb-6">
        <div className="max-w-4xl mx-auto px-4 sm:px-6">
          <nav className="flex space-x-2 sm:space-x-4 py-4 overflow-x-auto scrollbar-thin" role="tablist">
            <button
              onClick={() => setActiveTab('chat')}
              className={`tab-button whitespace-nowrap ${activeTab === 'chat' ? 'active' : ''}`}
              role="tab"
              aria-selected={activeTab === 'chat'}
            >
              <span className="flex items-center space-x-2">
                <span className="text-lg">💬</span>
                <span className="mobile-hidden">Sohbet</span>
              </span>
            </button>
            <button
              onClick={() => setActiveTab('neural')}
              className={`tab-button whitespace-nowrap ${activeTab === 'neural' ? 'active' : ''}`}
              role="tab"
              aria-selected={activeTab === 'neural'}
            >
              <span className="flex items-center space-x-2">
                <span className="text-lg">🌐</span>
                <span className="mobile-hidden">Sinir Ağı</span>
              </span>
            </button>
            <button
              onClick={() => setActiveTab('sozluk')}
              className={`tab-button whitespace-nowrap ${activeTab === 'sozluk' ? 'active' : ''}`}
              role="tab"
              aria-selected={activeTab === 'sozluk'}
            >
              <span className="flex items-center space-x-2">
                <span className="text-lg">📚</span>
                <span className="mobile-hidden">Türkçe Sözlük</span>
              </span>
            </button>
          </nav>
        </div>

        {/* Modern tab indicator line */}
        <div className="h-px bg-gradient-to-r from-transparent via-primary/30 to-transparent"></div>
      </div>

      {/* Modern Main Content Area */}
      <div className="flex-1 overflow-hidden px-4 sm:px-6">
        <div className="h-full max-w-7xl mx-auto animate-fade-in">
          {activeTab === 'chat' && <ChatPanel
            onSendMessage={handleSendMessage}
            onCorrectAnswer={handleCorrectAnswer}
            onShowMemory={() => setShowMemory(prev => !prev)}
            onClearChat={clearChat}
            onClearTraining={clearTraining}
            onFeedback={handleFeedback}
            messages={messages}
            isProcessing={isProcessing}
            memorySystem={memorySystemRef.current}
            relationCount={stats.relationCount}
            onToggleVoice={toggleVoice}
            isVoiceEnabled={isVoiceEnabled}
            onUserMessageLearned={handleSendMessageWithLearning}
          />}
          {activeTab === 'neural' && <NeuralNetworkPanel
            userNetworks={userNetworks}
            systemNetworks={systemNetworks}
            activatedNodes={activatedNodes as any}
            relations={relations}
            bidirectionalRelations={bidirectionalRelations}
            onRefresh={refreshNetwork}
            onShowCellDetails={handleCellDetails}
            onZoomIn={() => addToast("Yakınlaştırma özelliği 3D modunda kullanılabilir.", "info")}
            onZoomOut={() => addToast("Uzaklaştırma özelliği 3D modunda kullanılabilir.", "info")}
            onNewTraining={() => setShowCorrectAnswer(true)}
            onBatchTraining={() => setShowBatchTraining(true)}
            onAddCell={handleAddCells}
            onRemoveCell={handleRemoveCells}
            onToggleVoice={toggleVoice}
            isVoiceEnabled={isVoiceEnabled}
            totalNodeCount={stats.nodeCount}
            activeRelationCount={stats.relationCount}
          />}

          {activeTab === 'sozluk' && <TurkishDictionaryPanel />}
        </div>
      </div>

      {/* Modals */}
      <MemoryPanel
        memorySystem={memorySystemRef.current}
        isVisible={showMemory}
        onClose={() => setShowMemory(false)}
      />

      <CorrectAnswerModal
        isOpen={showCorrectAnswer}
        originalQuestion={currentQuestion}
        onSubmit={(answer, editedQuestion) => {
          if (editedQuestion && editedQuestion !== currentQuestion) {
            setCurrentQuestion(editedQuestion);
          }
          submitCorrectAnswer(answer);
        }}
        onClose={() => {
          setShowCorrectAnswer(false);
          setCurrentQuestion('');
        }}
      />

      <BatchTrainingModal
        isOpen={showBatchTraining}
        onSubmit={batchTrainNetwork}
        onClose={() => setShowBatchTraining(false)}
        isProcessing={trainingProgress > 0 && trainingProgress < 100}
        progress={trainingProgress}
      />

      <CellDetailsModal
        isOpen={showCellDetails}
        node={selectedCell}
        relations={relations}
        bidirectionalRelations={bidirectionalRelations}
        onClose={() => setShowCellDetails(false)}
      />

      <AIStatusPanel
        advancedAI={advancedAI}
        isVisible={showAIStatus}
        onClose={() => setShowAIStatus(false)}
      />
    </div>
  );
}